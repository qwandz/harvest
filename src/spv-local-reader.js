/**
 * SPV (general, not e-Factura): local-only, read-only transport contract.
 * This module does not supply a network or certificate implementation. A trusted
 * local connector must inject a hardware/OS-backed mutual-TLS transport.
 * Never wire this directly to browser or Cloudflare fetch or a user-supplied URL.
 */
const origin = 'https://webserviced.anaf.ro';
const prefix = '/SPVWS2/rest/';
const maxListBytes = 512 * 1024;
const maxPdfBytes = 2 * 1024 * 1024;
const maxMessages = 1000;

const errors = Object.freeze({
  invalid_scope: 'Compania sau intervalul SPV nu este valid.',
  invalid_message: 'Identificatorul documentului SPV nu este valid.',
  transport_unavailable: 'Transportul local SPV nu este disponibil.',
  timeout: 'Termenul de așteptare SPV a expirat.',
  provider_error: 'SPV nu a confirmat răspunsul solicitat.',
  unsafe_response: 'Răspunsul SPV nu respectă contractul local.',
  scope_mismatch: 'Răspunsul SPV nu confirmă firma selectată.',
  not_listed: 'Documentul nu apare în lista actuală a firmei selectate.',
  unsupported_file: 'Documentul nu este un fișier PDF conform contractului local.',
});

export class SpvReadError extends Error {
  constructor(code) {
    const safeCode = Object.hasOwn(errors, code) ? code : 'unsafe_response';
    super(errors[safeCode]);
    this.name = 'SpvReadError';
    this.code = safeCode;
  }
}

function fail(code) {
  throw new SpvReadError(code);
}
function scope(cui, days) {
  // Company identifier only; never accept a 13-digit individual CNP.
  if (typeof cui !== 'string' || !/^[1-9][0-9]{1,9}$/.test(cui)
    || !Number.isInteger(days) || days < 1 || days > 50) fail('invalid_scope');
  return { cui, days };
}
function messageId(id) {
  if (typeof id !== 'string' || !/^[1-9][0-9]{0,29}$/.test(id)) fail('invalid_message');
  return id;
}
function exactUrl(path, params) {
  const url = new URL(origin + prefix + path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  return url.toString();
}
function localDate(value) {
  if (typeof value !== 'string') fail('unsafe_response');
  const match = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!match) fail('unsafe_response');
  const [, d, m, y, h, min, sec] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || year > 9999 || date.getUTCFullYear() !== year
    || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day
    || Number(h) > 23 || Number(min) > 59 || Number(sec) > 59) fail('unsafe_response');
  // ANAF example is local civil time without a timezone; preserve, don't invent UTC.
  return value;
}

async function boundedBytes(response, limit, signal) {
  const length = response.headers.get('content-length');
  if (length !== null && (!/^\d{1,12}$/.test(length) || Number(length) > limit)) fail('unsafe_response');
  if (!response.body || typeof response.body.getReader !== 'function') fail('unsafe_response');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0, completed = false;
  const onAbort = () => { try { void reader.cancel().catch(() => {}); } catch {} };
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    if (signal.aborted) fail('timeout');
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) fail('timeout');
      if (done) { completed = true; break; }
      if (!(value instanceof Uint8Array) || !value.byteLength) fail('unsafe_response');
      size += value.byteLength;
      if (size > limit) fail('unsafe_response');
      chunks.push(value.slice());
    }
    if (!size || (length !== null && Number(length) !== size)) fail('unsafe_response');
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } finally {
    signal.removeEventListener('abort', onAbort);
    if (!completed) onAbort();
    try { reader.releaseLock(); } catch {}
  }
}

function parseList(bytes, cui) {
  let body;
  try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail('unsafe_response'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('unsafe_response');
  // The historical service also reports errors as HTTP 200 with "eroare".
  // No error text is returned, and no error is interpreted as an empty successful list.
  if (Object.hasOwn(body, 'eroare')) fail('provider_error');
  if (typeof body.cui !== 'string' || !body.cui.split(',').map(v => v.trim()).includes(cui)) fail('scope_mismatch');
  if (!Array.isArray(body.mesaje) || body.mesaje.length > maxMessages) fail('unsafe_response');
  const seen = new Set();
  const messages = [];
  for (const row of body.mesaje) {
    // Even though cif is in the URL, fail closed if the provider returns another firm.
    if (!row || typeof row !== 'object' || row.cif !== cui) fail('scope_mismatch');
    const id = messageId(row.id);
    if (seen.has(id)) fail('unsafe_response');
    seen.add(id);
    const dateLocal = localDate(row.data_creare);
    if (typeof row.tip !== 'string' || !row.tip.trim() || row.tip.length > 100) fail('unsafe_response');
    // Never pass descriptions, CNP, certificate serial, request IDs or other firms.
    messages.push({ id, companyCui: cui, dateLocal, category: row.tip === 'RECIPISA' ? 'RECIPISA' : 'ALT_DOCUMENT' });
  }
  return messages;
}

function assertPdf(bytes) {
  const decoder = new TextDecoder('iso-8859-1');
  if (!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(decoder.decode(bytes.subarray(0, 16)))
    || !/%%EOF[\x00\t\n\f\r ]*$/.test(decoder.decode(bytes.subarray(Math.max(0, bytes.length - 1024))))) {
    fail('unsupported_file');
  }
  // Envelope check only. PDF contents remain untrusted and are never rendered here.
}

/**
 * transport is an explicitly injected TRUSTED LOCAL function returning a web
 * Response-like object: verified final .url, .redirected === false, status,
 * headers and a readable byte stream. It MUST enforce HTTPS hostname and
 * platform certificate validation and use the locally selected client identity.
 * Abort signal must cancel transport/I/O. No service, URL, path or token can
 * be selected by untrusted remote input. No transport is provided here.
 */
export function createLocalSpvReader({ companyCui, days, transport, timeoutMs = 15000 }) {
  const selected = scope(companyCui, days);
  if (typeof transport !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 20000) {
    fail('transport_unavailable');
  }
  async function get(url, accept, allowedTypes, limit) {
    const controller = new AbortController();
    let timer;
    try {
      return await Promise.race([
        (async () => {
          const response = await transport(url, {
            method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store',
            headers: { accept }, signal: controller.signal,
          });
          if (controller.signal.aborted) fail('timeout');
          if (!response || response.url !== url || response.redirected !== false) fail('unsafe_response');
          if (response.status !== 200) fail('provider_error');
          const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          if (!allowedTypes.includes(type)) fail('unsafe_response');
          return await boundedBytes(response, limit, controller.signal);
        })(),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new SpvReadError('timeout'));
          }, timeoutMs);
        }),
      ]);
    } catch (error) {
      // Do not propagate remote error text, stack, URLs, credentials or response bodies.
      throw new SpvReadError(error instanceof SpvReadError ? error.code : 'transport_unavailable');
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }

  async function list() {
    const url = exactUrl('listaMesaje', { zile: selected.days, cif: selected.cui });
    const bytes = await get(url, 'application/json', ['application/json'], maxListBytes);
    return parseList(bytes, selected.cui);
  }

  async function download(id) {
    const exactId = messageId(id);
    // Always refresh membership (no unscoped ID, stale signed listing or caller assertion).
    const messages = await list();
    if (!messages.some(row => row.id === exactId)) fail('not_listed');
    const url = exactUrl('descarcare', { id: exactId });
    const bytes = await get(url, 'application/pdf', ['application/pdf', 'application/octet-stream'], maxPdfBytes);
    assertPdf(bytes);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return {
      id: exactId, companyCui: selected.cui, mime: 'application/pdf',
      filename: 'spv-' + exactId + '.pdf', size: bytes.length,
      sha256: Array.from(digest, b => b.toString(16).padStart(2, '0')).join(''),
      bytes, untrustedFile: true,
    };
  }

  return Object.freeze({ list, download });
}
