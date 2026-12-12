import {visualiserPage,withRoomPreview} from '@/lib/room-visualiser/server';
import { designGuideResponse } from '@/lib/storefront/design-guide-response';
import {searchVisualiserFabrics} from '@/lib/room-visualiser/visualiser-catalogue';
import { NextResponse } from "next/server";
import { roomsCommand } from '@/lib/storefront/rooms-server';
import { roomsCustomerError } from '@/lib/storefront/rooms-core';
import {proxyCustomerSession,proxyCustomerCommand,proxyConsultationAsset} from '@/lib/storefront/hci-proxy-server';
import { premiumProxyAsset, premiumProxyCommand, premiumProxyPage, premiumProxySession } from '@/lib/storefront/hci-premium-proxy-server';
import { prepareSampleOrder } from "@/lib/storefront/sample-order-server";
import { buildDatabaseShopifyCatalogPayload } from "@/lib/storefront/shopify-database-contract";
import { calculateStagingPrice, classifyServerSpecialistReview } from "@/lib/storefront/server-staging-pricing";
import type { SpecialistReviewRequest, StagingPriceRequest } from "@/lib/storefront/staging-pricing";
import { customerSafeApiError, readBoundedJson } from "@/lib/storefront/staging-api";
import { createStagingReviewRequest } from "@/lib/storefront/review-request-repository";
import {
  prepareServerStagingCheckoutHandoff,
  type ServerStagingCheckoutHandoffInput,
} from "@/lib/storefront/checkout-handoff-server";
import { assertBoundedProxyRequest, PUBLIC_NO_STORE_HEADERS, readHardLimitedRequestBytes } from "@/lib/storefront/security/http";
import { authenticateShopifyAppProxy, claimShopifyMutationReplay } from "@/lib/storefront/security/shopify-app-proxy";
import {
  isShopifyProxyOperation,
  SHOPIFY_PROXY_OPERATION_POLICY,
  type ShopifyProxyOperation,
} from "@/lib/storefront/security/shopify-proxy-operations";
import { parseProxyReviewRequest } from "@/lib/storefront/security/shopify-proxy-review-controller";
import { endpointRateLimitResponse } from "@/lib/storefront/security/endpoint-rate-limit";
import { getCustomerReviewAcceptance } from "@/lib/storefront/review-acceptance-server";
import { retailFabricDetail, searchRetailFabrics, searchNailaRetailFabrics } from "@/lib/fabric-master/retail-repository";
import { browseCard } from "@/lib/fabric-master/browse-card";
import { nailaEnabled } from '@/lib/storefront/naila/server';
import { assertNailaRehearsalRequest } from '@/lib/storefront/naila/rehearsal-access';
import { serveNailaCatalog } from '@/lib/storefront/naila/catalog-route';
import { NAILA_PREPARED_UNAVAILABLE, NAILA_PREPARED_MESSAGE } from '@/lib/fabric-master/naila-prepared-browse';
import { parseJourneyBatch } from '@/lib/storefront/customer-journey';
import { createSupplierServiceClient } from '@/lib/supabase/supplier-service';
import { recordOperationalError } from '@/lib/storefront/operational-error';
import { priceRejectionDetails } from '@/lib/storefront/price-rejection';
import { priceDiagnosticContext } from '@/lib/storefront/price-diagnostics';
import { catalogueFailureStatus } from '@/lib/storefront/catalogue-failure';

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;


function priceDiagnosticCode(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message === 'Window type or fabric is unavailable') return 'FABRIC_OR_WINDOW_UNAVAILABLE';
  if (message === 'MTM_HARDWARE_MEASUREMENT_BASIS_INCOMPATIBLE') return 'MEASUREMENT_BASIS_INCOMPATIBLE';
  if (message === 'Curtain configuration is incomplete or invalid') return 'CONFIGURATION_INVALID';
  if (message === 'Width and drop must be valid numbers') return 'MEASUREMENT_INVALID';
  if (message === 'STAGING_REQUEST_INVALID_JSON') return 'REQUEST_INVALID_JSON';
  if (message === 'STAGING_REQUEST_TOO_LARGE') return 'REQUEST_TOO_LARGE';
  if (message === 'MTM_AUTOMATED_OPENING_UNAVAILABLE') return 'OPENING_UNAVAILABLE';
  return 'PRICE_REJECTION_UNCLASSIFIED';
}

function errorResponse(error: unknown, fallback: string, operation?: string) {
  const rateLimit = endpointRateLimitResponse(error);
  const code = error instanceof Error ? error.message : "";
  // Keep operational diagnostics private and bounded; never log request bodies or supplier values.
  const diagnosticCode = code.split(":", 1)[0];
  // Production retains only bounded HCI/delivery codes so a fail-closed guided
  // consultation boundary can be diagnosed without logging request data.
  if (process.env.VERCEL_ENV === "preview" || /^(HCI_|DIRECTION_)/.test(diagnosticCode)) {
    console.error("CURTAINSUK_STAGING_REQUEST_FAILED", /^[A-Z][A-Z0-9_]{2,100}$/.test(diagnosticCode) ? diagnosticCode : "UNCLASSIFIED_FAILURE");
  }
  if (code === NAILA_PREPARED_UNAVAILABLE) return NextResponse.json({ error: NAILA_PREPARED_MESSAGE, code }, { status: 503, headers: PUBLIC_NO_STORE_HEADERS });
  const replayStatus = code === "SHOPIFY_PROXY_REPLAY_DETECTED" ? 409 : null;
  const replayUnavailable = code === "SHOPIFY_PROXY_REPLAY_UNAVAILABLE";
  const hciStatus = code==='HCI_SESSION_REQUIRED'?401:code==='HCI_SESSION_CONFLICT'?409:code==='HCI_ORIGIN_DENIED'?403:code==='HCI_DISABLED'?404:null;
  const status = rateLimit?.status ?? replayStatus ?? hciStatus ?? (replayUnavailable
    ? 503
    : code.startsWith("SHOPIFY_PROXY_")
        ? 401
        : operation === 'catalog' ? catalogueFailureStatus(error) : 400);
  const priceRejection = operation === 'price' && status === 400 ? priceRejectionDetails(error) : null;
  const message = rateLimit?.message ?? (replayStatus
    ? "This signed request has already been processed."
    : replayUnavailable
      ? "This service is temporarily unavailable."
      : code.startsWith("SHOPIFY_PROXY_")
        ? "Request authentication failed."
        : priceRejection?.customerMessage ?? customerSafeApiError(error, fallback));
  const replayHeader: Record<string, string> = {};
  if (replayStatus) {
    replayHeader["X-CurtainsUK-Rejection-Reason"] = "REPLAY_DETECTED";
  } else if (replayUnavailable) {
    replayHeader["X-CurtainsUK-Rejection-Reason"] = "REPLAY_PROTECTION_UNAVAILABLE";
  }
  const diagnosticHeader: Record<string, string> = {};
  if (operation === 'price' && status === 400) {
    diagnosticHeader['X-CurtainsUK-Diagnostic-Code'] = priceRejection?.diagnosticCode ?? priceDiagnosticCode(error);
  }
  return NextResponse.json({ error: message }, {
    status,
    headers: { ...PUBLIC_NO_STORE_HEADERS, ...(rateLimit?.headers ?? {}), ...replayHeader, ...diagnosticHeader },
  });
}

async function operation(request: Request, rawOperation: string) {
  if (!isShopifyProxyOperation(rawOperation)) throw new Error("SHOPIFY_PROXY_OPERATION_DENIED");
  const selected = rawOperation as ShopifyProxyOperation;
  const policy = SHOPIFY_PROXY_OPERATION_POLICY[selected];
  assertBoundedProxyRequest(request, {
    methods: policy.methods,
    maximumBytes: policy.maximumBytes,
    acceptedContentTypes: selected === "review-request"
      ? ["multipart/form-data"]
      : policy.methods.includes('GET')
        ? undefined
        : ["application/json"],
  });
  const proxyContext = await authenticateShopifyAppProxy({ request, operation: selected, rateLimit: policy.rateLimit });
  if (selected === "review-request" || selected === "checkout-handoff") {
    const bodyBytes = await readHardLimitedRequestBytes(request.clone(), policy.maximumBytes);
    await claimShopifyMutationReplay({ request, context: proxyContext, operation: selected, bodyBytes });
  }
  return selected;
}

export async function GET(request: Request, context: { params: Promise<{ operation: string }> }) {
  try {
    const selected = await operation(request, (await context.params).operation);
    if (selected === 'room-visualiser') return visualiserPage(request);
    if (selected === 'design-guide') return designGuideResponse(request);
    if (selected === 'fabric-sitemap') return (await import('@/lib/storefront/fabric-sitemap-response')).fabricSitemapResponse();
    if(selected==='consultation')return new URL(request.url).searchParams.get('experience')==='premium' ? premiumProxyPage() : proxyConsultationAsset('consultation.html');
    if(selected==='premium-asset')return premiumProxyAsset(new URL(request.url).searchParams.get('name')??'');
    if(selected==='premium-catalog') {
      const fabric = await retailFabricDetail(new URL(request.url).searchParams.get('fabric') ?? '');
      return NextResponse.json({ fabric }, { status: fabric ? 200 : 404, headers: PUBLIC_NO_STORE_HEADERS });
    }
    if(selected==='image-privacy')return proxyConsultationAsset('privacy.html');
    if(selected==='consultation-asset')return proxyConsultationAsset(new URL(request.url).searchParams.get('name')??'');
    if (selected === 'naila-catalog') {
      assertNailaRehearsalRequest(request);
      return NextResponse.json(await serveNailaCatalog(new URL(request.url).searchParams, nailaEnabled(), searchNailaRetailFabrics), { headers: PUBLIC_NO_STORE_HEADERS });
    }
    if (selected !== "catalog") throw new Error("SHOPIFY_PROXY_METHOD_DENIED");
    const params = new URL(request.url).searchParams;
    const visualiser=params.get('visualiser')==='1';
    if(visualiser){params.delete('naila');params.delete('browseGuide');params.delete('guidePrice');}
    if (params.get('naila') === '1') assertNailaRehearsalRequest(request);
    if (params.get("view") === "retail") {
      if (params.has("fabric")) {
        const fabric = await retailFabricDetail(params.get("fabric") ?? "", params.get('browseGuide') === '1', visualiser ? {includeIntelligence:false} : {});
        return NextResponse.json({ fabric: fabric ? withRoomPreview(fabric) : null }, { status: fabric ? 200 : 404, headers: PUBLIC_NO_STORE_HEADERS });
      }
      if (visualiser) return NextResponse.json(await searchVisualiserFabrics(params), { headers: PUBLIC_NO_STORE_HEADERS });
      const naila = params.get('naila') === '1';
      if (naila) return NextResponse.json(await serveNailaCatalog(params, nailaEnabled(), searchNailaRetailFabrics), { headers: PUBLIC_NO_STORE_HEADERS });
      const result=await searchRetailFabrics(params,visualiser?{includeIntelligence:false}:{});
      if (params.get('browseCards') === '1' && params.get('browseGuide') === '1') {
        return NextResponse.json({...result, fabrics: result.fabrics.map(withRoomPreview).map(browseCard),
          facets: { guidePrices: result.facets.guidePrices, discovery: result.facets.discovery }}, { headers: PUBLIC_NO_STORE_HEADERS });
      }
      return NextResponse.json({...result,fabrics:result.fabrics.map(withRoomPreview)}, { headers: PUBLIC_NO_STORE_HEADERS });
    }
    return NextResponse.json(await buildDatabaseShopifyCatalogPayload(params.get("fabric") ?? undefined), { headers: PUBLIC_NO_STORE_HEADERS });
  } catch (error) {
    const raw = (await context.params).operation;
    const response = errorResponse(error, "Unable to load the fabric catalogue", raw);
    if (response.status >= 500) {
      const requestId = await recordOperationalError({ routePath: isShopifyProxyOperation(raw) ? `/api/staging/shopify-proxy/${raw}` : '/api/staging/shopify-proxy',
        code: 'APP_PROXY_UNAVAILABLE', status: response.status, source: 'HANDLED', cause: error });
      response.headers.set('X-CurtainsUK-Request-Id', requestId);
      if (raw === 'catalog') response.headers.set('X-CurtainsUK-Diagnostic-Code', 'CATALOGUE_SERVICE_UNAVAILABLE');
    }
    return response;
  }
}

export async function POST(request: Request, context: { params: Promise<{ operation: string }> }) {
  try {
    const selected = await operation(request, (await context.params).operation);
    if (selected === "journey") {
      if (request.headers.get("origin") !== "https://www.curtainsuk.com") throw Error("JOURNEY_ORIGIN_INVALID");
      const body = await readHardLimitedRequestBytes(request, 4096);
      let payload: unknown;
      try { payload = JSON.parse(new TextDecoder().decode(body)); }
      catch { throw Error("JOURNEY_INPUT_INVALID"); }
      const events = parseJourneyBatch(payload, request.headers.get("user-agent") ?? "");
      const requestId = crypto.randomUUID();
      const { error } = await createSupplierServiceClient().from("customer_journey_events").upsert(events.map((event) => ({ ...event, request_id: requestId })), { onConflict: "event_id", ignoreDuplicates: true });
      if (error) {
        console.error("CURTAINSUK_JOURNEY_PERSIST_FAILED", requestId);
        await recordOperationalError({ routePath: '/api/staging/shopify-proxy/journey', code: 'JOURNEY_PERSIST_FAILED', status: 503, source: 'HANDLED' });
        return new NextResponse(null, { status: 503, headers: PUBLIC_NO_STORE_HEADERS });
      }
      return new NextResponse(null, { status: 204, headers: PUBLIC_NO_STORE_HEADERS });
    }
    if(selected==='premium-session' || selected==='premium-command') {
      if(request.headers.get('origin')!=='https://www.curtainsuk.com')throw Error('HCI_ORIGIN_DENIED');
      return NextResponse.json(selected==='premium-session'?premiumProxySession():await premiumProxyCommand(await readBoundedJson(request,3_000_000)),{headers:PUBLIC_NO_STORE_HEADERS});
    }
    if(selected==='hci-session' || selected==='hci-command') {
      if(request.headers.get('origin')!=='https://www.curtainsuk.com')throw Error('HCI_ORIGIN_DENIED');
      return NextResponse.json(selected==='hci-session'?proxyCustomerSession():await proxyCustomerCommand(await readBoundedJson(request,3_000_000)),{headers:PUBLIC_NO_STORE_HEADERS});
    }
    if (selected === "price") {
      const input = await readBoundedJson<StagingPriceRequest>(request);
      try {
        return NextResponse.json(await calculateStagingPrice(input), { headers: PUBLIC_NO_STORE_HEADERS });
      } catch (error) {
        const response = errorResponse(error, 'Unable to check this curtain price', 'price');
        if (response.status >= 500) throw error;
        if (response.status === 400) response.headers.set('X-CurtainsUK-Pricing-Context', JSON.stringify(
          priceDiagnosticContext(input, request.headers.get('X-CurtainsUK-Storefront-Release'), process.env.VERCEL_DEPLOYMENT_ID),
        ));
        return response;
      }
    }
    if (selected === "rooms") {
      const payload = await readBoundedJson(request, 512 * 1024);
      try {
        return NextResponse.json(await roomsCommand(payload), { headers: PUBLIC_NO_STORE_HEADERS });
      } catch (error) {
        return NextResponse.json({ status: 'ERROR', error: roomsCustomerError(error) }, { status: 409, headers: PUBLIC_NO_STORE_HEADERS });
      }
    }
    if (selected === "sample-order") {
      return NextResponse.json(await prepareSampleOrder(await readBoundedJson(request,4096)), {headers:PUBLIC_NO_STORE_HEADERS});
    }
    if (selected === "specialist-review") {
      return NextResponse.json(await classifyServerSpecialistReview(await readBoundedJson<SpecialistReviewRequest>(request)), {
        headers: PUBLIC_NO_STORE_HEADERS,
      });
    }
    if (selected === "review-request") {
      const parsed = await parseProxyReviewRequest(request);
      return NextResponse.json(await createStagingReviewRequest(parsed), { status: 201, headers: PUBLIC_NO_STORE_HEADERS });
    }
    if (selected === "review-acceptance") {
      return NextResponse.json(await getCustomerReviewAcceptance(await readBoundedJson(request, 8 * 1024)), {
        headers: PUBLIC_NO_STORE_HEADERS,
      });
    }
    if (selected === "checkout-handoff") {
      const input = await readBoundedJson<ServerStagingCheckoutHandoffInput>(request);
      return NextResponse.json(await prepareServerStagingCheckoutHandoff(input), { headers: PUBLIC_NO_STORE_HEADERS });
    }
    throw new Error("SHOPIFY_PROXY_METHOD_DENIED");
  } catch (error) {
    const response = errorResponse(error, "Unable to process this request", (await context.params).operation);
    if (response.status >= 500) {
      const raw = (await context.params).operation;
      await recordOperationalError({ routePath: isShopifyProxyOperation(raw) ? `/api/staging/shopify-proxy/${raw}` : '/api/staging/shopify-proxy',
        code: 'APP_PROXY_UNAVAILABLE', status: response.status, source: 'HANDLED', cause: error });
    }
    return response;
  }
}
