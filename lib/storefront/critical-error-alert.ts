import 'server-only';
import { createHash } from 'node:crypto';
import { Resend } from 'resend';
import { createSupplierServiceClient } from '@/lib/supabase/supplier-service';

const dashboard = 'https://curtainsuk-production-api.vercel.app/admin/error-centre';
type ServiceEvent = { code: string; status: number; route_path: string };
type Group = { code: string; path: string; count: number };

export function completedTenMinuteWindow(now = new Date()) {
  const end = Math.floor(now.getTime() / 600_000) * 600_000;
  return { start: new Date(end - 600_000), end: new Date(end) };
}

/** Browser reports stay in the dashboard; they do not establish a service outage. */
export function criticalGroups(service: ServiceEvent[]) {
  const groups = new Map<string, Group>();
  for (const event of service) {
    if (!Number.isInteger(event.status) || event.status < 500 || event.status > 599
      || /^(?:HOURLY_DIGEST_|CRITICAL_ALERT_|MONITOR_STALE_ALERT_)/.test(event.code)
      // These diagnostic reports default to 500 even when their HTTP response succeeds.
      || /^SMART_TRACK_.*_FAILED$/.test(event.code)) continue;
    const key = `${event.code}\n${event.route_path}`;
    const group = groups.get(key) ?? { code: event.code, path: event.route_path, count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

export function criticalAlertNotification(group: Group, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const fingerprint = createHash('sha256').update(`${group.code}\n${group.path}`).digest('hex');
  return {
    idempotencyKey: `curtainsuk-service-attention/${day}/${fingerprint}`,
    subject: `CurtainsUK service needs attention: ${group.code}`,
    // The payload must stay stable for the daily key, even when counts change.
    text: `A server-recorded service failure needs investigation.\n\n` +
      `Code: ${group.code}\nRoute: ${group.path}\nAlert date: ${day} UTC\n\n` +
      `Current counts and details: ${dashboard}\n\n` +
      'Repeat records for this code and route are grouped into one email per UTC day. ' +
      'Records are not a count of affected customers or lost orders.',
  };
}

export async function sendCriticalErrorAlert(now = new Date()) {
  const { start, end } = completedTenMinuteWindow(now);
  const { data, error } = await createSupplierServiceClient().from('customer_operational_errors')
    .select('code,status,route_path').gte('occurred_at', start.toISOString())
    .lt('occurred_at', end.toISOString()).limit(500);
  if (error) throw Error('CRITICAL_ALERT_QUERY_FAILED');
  const groups = criticalGroups((data ?? []) as ServiceEvent[]);
  if (!groups.length) return 'none';
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CURTAINSUK_VISIT_ALERT_FROM;
  const to = process.env.CURTAINSUK_VISIT_ALERT_EMAIL;
  if (!apiKey || !from || !to) throw Error('CRITICAL_ALERT_NOT_CONFIGURED');
  const mailer = new Resend(apiKey);
  for (const group of groups) {
    const { idempotencyKey, ...message } = criticalAlertNotification(group, now);
    const result = await mailer.emails.send({ from, to: [to], ...message }, { idempotencyKey });
    if (result.error || !result.data?.id) throw Error('CRITICAL_ALERT_DELIVERY_FAILED');
  }
  return 'sent';
}
