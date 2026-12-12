// Serialized by Playwright into the page: do not depend on module scope here.
export function romanCurrentPriceReady() {
  const value = document.querySelector('#price')?.textContent?.trim() || '';
  return /^£\d[\d,]*(?:\.\d{2})?$/.test(value) && Number(value.replace(/[£,]/g, '')) > 0;
}

// An empty, unauthenticated boundary probe cannot prepare an order or consultation.
// Recover once from an upstream failure; a wrong authentication response still fails.
export async function expectedSignIn(request, url, pause = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    try { response = await request.post(url, { data: {}, timeout: 15000 }); }
    catch (error) { if (attempt) throw error; await pause(750); continue; }
    const status = response.status();
    if (status >= 500 && status <= 599 && !attempt) { await pause(750); continue; }
    const text = await response.text();
    let body;
    try { body = text.length <= 2048 ? JSON.parse(text) : null; }
    catch { throw Error(`Adviser sign-in response HTTP ${status} was not JSON`); }
    if (status !== 401 || body?.error !== 'CUSTOMER_SIGN_IN_REQUIRED')
      throw Error(`Expected adviser sign-in boundary changed (HTTP ${status})`);
    return;
  }
}
