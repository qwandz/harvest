// Bounded RO e-Transport list transport; invoked only by the disabled-by-default separate authorization route.
// Source: https://mfinante.gov.ro/static/10/eTransport/etransport_01072024.pdf
const HOST = 'https://api.anaf.ro';
const MAX_BYTES = 512 * 1024;
const MAX_ROWS = 500;
const TYPES = new Set(['NOT', 'COR', 'DEL', 'CON', 'MVH']);
const fail = (code) => Object.assign(new Error('RO e-Transport: ' + code), {code});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const companyCui = value => typeof value === 'string' && /^[1-9]\d{1,9}$/.test(value);
const boundId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const mode = value => value === 'test' || value === 'prod';
const fiscalId = value => typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
const itemId = value => {
  value = fiscalId(value);
  return typeof value === 'string' && /^[1-9]\d{0,29}$/.test(value) ? value : null;
};
const tokenValid = token => typeof token === 'string' && token.length >= 8 &&
  token.length <= 16000 && /^[A-Za-z0-9\-._~+/]+=*$/.test(token);
// The official PDF identifies data_creare, but does not specify its serialized format.
// Accept only a narrow, printable date-like value in synthetic fixtures; no timezone,
// chronological or legal inference is made from it.
const creation = value => typeof value === 'string' && value.length >= 8 &&
  value.length <= 35 && /^\d{4}[-./]?\d{2}[-./]?\d{2}(?:[T ]?\d{2}:?\d{2}(?::?\d{2})?(?:\.\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value);
function checkScope(authorization, request) {
  // authorization MUST be constructed by the future server from the authenticated
  // owner session, selected firm, distinct E-Transport credential record + consent.
  // A browser payload or generic e-Factura token is not an authorization record.
  if (!object(authorization) || !object(request) ||
      authorization.service !== 'anaf-etransport' || authorization.enabled !== true ||
      !mode(authorization.environment) || request.environment !== authorization.environment ||
      !boundId(authorization.tenantId) || authorization.tenantId !== request.tenantId ||
      !boundId(authorization.companyId) || authorization.companyId !== request.companyId ||
      !companyCui(authorization.cui) || request.cui !== authorization.cui ||
      !tokenValid(authorization.accessToken)) throw fail('scope_not_authorized');
  if (!Number.isInteger(request.days) || request.days < 1 || request.days > 60)
    throw fail('invalid_days');
}
async function cancel(response) {
  try { await response?.body?.cancel(); } catch { /* intentionally redacted */ }
}
async function readJson(response) {
  const ct = response.headers?.get('content-type') ?? '';
  const cl = response.headers?.get('content-length');
  if (!/^application\/json(?:\s*;|$)/i.test(ct) ||
      (cl !== null && cl !== undefined && (!/^\d+$/.test(cl) || Number(cl) > MAX_BYTES))) {
    await cancel(response);
    throw fail('unsupported_response');
  }
  if (!response.body || typeof response.body.getReader !== 'function') throw fail('unsupported_response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw fail('unsupported_response');
      size += value.byteLength;
      if (size > MAX_BYTES) throw fail('response_too_large');
      text += decoder.decode(value, {stream: true});
    }
    text += decoder.decode();
    return JSON.parse(text);
  } catch (error) {
    // No provider text, token, payload or underlying error is exposed.
    try { await reader.cancel(); } catch { /* intentionally redacted */ }
    throw fail(error?.code === 'response_too_large' ? 'response_too_large' : 'invalid_json');
  } finally {
    reader.releaseLock();
  }
}
export function normalizeETransportList(data, cui) {
  if (!companyCui(cui)) throw fail('scope_not_authorized');
  // ANAF documents per-row fields, not the top-level response envelope.
  // Accept a bare array only for the bounded foundation / synthetic contract.
  // Other shapes must be reviewed against an authorized, anonymized fixture.
  if (!Array.isArray(data)) throw fail('unverified_envelope');
  if (data.length > MAX_ROWS) throw fail('response_too_large');
  return data.map(row => {
    if (!object(row) || fiscalId(row.cod_decl) !== cui || !TYPES.has(row.tip) ||
        !['OK', 'ERR'].includes(row.stare) || !['A', 'I'].includes(row.sursa) ||
        !creation(row.data_creare) ||
        (row.stare === 'OK' && !['NOT', 'MVH'].includes(row.tip))) throw fail('unverified_row');
    const id = row.id_incarcare == null ? null : itemId(row.id_incarcare);
    if ((row.id_incarcare != null && id === null) || (row.sursa === 'A' && !id))
      throw fail('unverified_row');
    // Return only normalized fields; no partner identifiers, vehicles, addresses,
    // UIT, error notices or arbitrary properties leave the transport layer.
    return {type: row.tip, status: row.stare, source: row.sursa, createdAtSource: row.data_creare, uploadId: id};
  });
}
export async function listETransportNotices({authorization, request, fetcher}) {
  checkScope(authorization, request);
  if (typeof fetcher !== 'function') throw fail('transport_not_configured');
  const url = HOST + '/' + request.environment + '/ETRANSPORT/ws/v1/lista/' + request.days + '/' + request.cui;
  let response;
  try {
    response = await fetcher(url, {
      method: 'GET',
      headers: {Authorization: 'Bearer ' + authorization.accessToken, Accept: 'application/json'},
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw fail('request_failed');
  }
  if (!response || response.redirected || (response.url && response.url !== url)) {
    await cancel(response);
    throw fail('unexpected_redirect');
  }
  if (response.status !== 200) {
    await cancel(response);
    throw fail([401,403].includes(response.status) ? 'authorization_rejected' :
      response.status === 429 ? 'rate_limited' : 'provider_unavailable');
  }
  const data = await readJson(response);
  return {requestedDays: request.days, environment: request.environment,
    notices: normalizeETransportList(data, request.cui),
    // Explicitly not a statement about official completeness or legal compliance.
    verifiedLiveEnvelope: false};
}
