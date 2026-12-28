import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createLocalSpvReader, SpvReadError } from '../src/spv-local-reader.js';

const cui = '12345678';
const listUrl = 'https://webserviced.anaf.ro/SPVWS2/rest/listaMesaje?zile=5&cif=12345678';
const downloadUrl = 'https://webserviced.anaf.ro/SPVWS2/rest/descarcare?id=100000000';
const row = { id: '100000000', cif: cui, data_creare: '29.02.2024 12:00:00', tip: 'RECIPISA',
  id_solicitare: 'secret-request-id', detalii: 'CNPatestat-SECRET-PERSONAL' };
const envelope = () => ({ cui: cui + ',87654321,1111111111118', cnp: '1111111111118',
  serial: 'SECRET-SERIAL', titlu: 'LISTA', mesaje: [structuredClone(row)] });
const pdf = new TextEncoder().encode('%PDF-1.7\nfixture only\n%%EOF\n');

function reply(url, body, { status = 200, type = 'application/json', finalUrl = url, redirected = false, length = null } = {}) {
  const bytes = body instanceof Uint8Array ? body : new TextEncoder().encode(JSON.stringify(body));
  const headers = new Headers({ 'content-type': type });
  if (length !== null) headers.set('content-length', String(length));
  const stream = new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } });
  return { status, url: finalUrl, redirected, headers, body: stream };
}
function makeReader(transport, options = {}) {
  return createLocalSpvReader({ companyCui: cui, days: 5, transport, ...options });
}
function code(expected) {
  return error => error instanceof SpvReadError && error.code === expected
    && !String(error).includes('SECRET') && !String(error).includes('1111111111118');
}

test('SPV local adapter uses only fixed GET listing and returns explicitly allowed fields', async () => {
  const calls = [];
  const reader = makeReader(async (url, options) => { calls.push({ url, options }); return reply(url, envelope()); });
  assert.deepEqual(await reader.list(), [{
    id: row.id, companyCui: cui, dateLocal: row.data_creare, category: 'RECIPISA',
  }]);
  assert.equal(calls[0].url, listUrl);
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.redirect, 'error');
  assert.deepEqual(calls[0].options.headers, { accept: 'application/json' });
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls.length, 1);
});

test('unknown document type is reduced to a fixed category and no personal labels are returned', async () => {
  const obj = envelope();
  obj.mesaje[0].tip = 'SECRET-PERSONAL-TEXT';
  const list = await makeReader(async url => reply(url, obj)).list();
  assert.equal(list[0].category, 'ALT_DOCUMENT');
  assert.doesNotMatch(JSON.stringify(list), /SECRET|87654321|1111111111118/);
});

test('selected company exact entitlement and row scope are checked despite cif filter', async () => {
  const variants = [
    { ...envelope(), cui: '123456789,87654321' },
    { ...envelope(), cui: '87654321' },
    { ...envelope(), mesaje: [row, { ...row, id: '99', cif: '87654321' }] },
    { ...envelope(), mesaje: [{ ...row, cif: 12345678 }] },
  ];
  for (const obj of variants) await assert.rejects(makeReader(async url => reply(url, obj)).list(), code('scope_mismatch'));
});

test('only validated corporate scope, bounded integer window and injected local transport allowed', () => {
  for (const companyCui of [undefined, 12345678, '1111111111118', 'RO12345678', '012345678', '12&cif=7', 'https://bad']) {
    assert.throws(() => makeReader(async () => {}, { companyCui }), code('invalid_scope'));
  }
  for (const days of [0, 51, '5', 1.5, -1]) {
    assert.throws(() => makeReader(async () => {}, { days }), code('invalid_scope'));
  }
  assert.throws(() => makeReader(undefined), code('transport_unavailable'));
});

test('provider errors, malformed list and permission uncertainty never become empty successful lists', async () => {
  for (const body of [
    { titlu: 'Lista Mesaje', eroare: 'Nu exista mesaje in ultimele 5 zile SECRET' },
    { ...envelope(), eroare: 'SECRET no access' },
  ]) await assert.rejects(makeReader(async url => reply(url, body)).list(), code('provider_error'));
  await assert.rejects(makeReader(async url => reply(url, envelope(), { status: 403 })).list(), code('provider_error'));
  for (const body of [null, [], { ...envelope(), mesaje: null }, { ...envelope(), mesaje: [{ ...row, data_creare: '29.02.2025 12:00:00' }] },
    { ...envelope(), mesaje: [row, row] }, { ...envelope(), mesaje: new Array(1001).fill(row) }]) {
    await assert.rejects(makeReader(async url => reply(url, body)).list(), code('unsafe_response'));
  }
  const empty = { ...envelope(), mesaje: [] };
  assert.deepEqual(await makeReader(async url => reply(url, empty)).list(), []);
});

test('download only after current membership validation, fixed PDF endpoint and exact digest', async () => {
  const calls = [];
  const reader = makeReader(async (url, options) => {
    calls.push(url);
    if (url === listUrl) return reply(url, envelope());
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.accept, 'application/pdf');
    return reply(url, pdf, { type: 'application/pdf' });
  });
  const file = await reader.download(row.id);
  assert.deepEqual(calls, [listUrl, downloadUrl]);
  assert.deepEqual(file.bytes, pdf);
  assert.equal(file.sha256, createHash('sha256').update(pdf).digest('hex'));
  assert.equal(file.filename, 'spv-100000000.pdf');
  assert.equal(file.companyCui, cui);
  assert.equal(file.untrustedFile, true);
  assert.equal(file.size, pdf.length);
});

test('invalid, absent and stale IDs are rejected before any unscoped download', async () => {
  let calls = 0;
  const reader = makeReader(async url => { calls += 1; assert.equal(url, listUrl); return reply(url, envelope()); });
  for (const invalid of ['1&foo=2', 'https://bad', '012', 100000000, null]) {
    await assert.rejects(reader.download(invalid), code('invalid_message'));
  }
  assert.equal(calls, 0);
  await assert.rejects(reader.download('99999'), code('not_listed'));
  assert.equal(calls, 1);
  let generation = 0;
  const staleReader = makeReader(async url => {
    assert.equal(url, listUrl);
    generation += 1;
    return reply(url, generation === 1 ? envelope() : { ...envelope(), mesaje: [] });
  });
  assert.equal((await staleReader.list()).length, 1);
  await assert.rejects(staleReader.download(row.id), code('not_listed'));
});

test('JSON error, ZIP, XML, wrong magic and incomplete PDF cannot be returned as documents', async () => {
  const variants = [
    { bytes: new TextEncoder().encode('PK\u0003\u0004'), type: 'application/pdf', error: 'unsupported_file' },
    { bytes: new TextEncoder().encode('<xml>doc</xml>'), type: 'application/octet-stream', error: 'unsupported_file' },
    { bytes: new TextEncoder().encode('%PDF-1.7\nunfinished'), type: 'application/pdf', error: 'unsupported_file' },
    { bytes: new TextEncoder().encode('{"eroare":"SECRET"}'), type: 'application/json', error: 'unsafe_response' },
  ];
  for (const variant of variants) {
    const reader = makeReader(async url => url === listUrl ? reply(url, envelope()) : reply(url, variant.bytes, { type: variant.type }));
    await assert.rejects(reader.download(row.id), code(variant.error));
  }
});

test('redirects, destination changes, oversized and mismatched-length bodies fail closed', async () => {
  const bad = [
    url => reply(url, envelope(), { redirected: true }),
    url => reply(url, envelope(), { finalUrl: 'https://evil.invalid/' }),
    url => reply(url, envelope(), { length: 512 * 1024 + 1 }),
    url => reply(url, envelope(), { length: 10 }),
    url => reply(url, new Uint8Array(512 * 1024 + 1)),
    url => reply(url, envelope(), { type: 'text/html' }),
  ];
  for (const fn of bad) await assert.rejects(makeReader(async url => fn(url)).list(), code('unsafe_response'));
  const overPdf = makeReader(async url => url === listUrl ? reply(url, envelope()) : reply(url, new Uint8Array(2 * 1024 * 1024 + 1), { type: 'application/pdf' }));
  await assert.rejects(overPdf.download(row.id), code('unsafe_response'));
});

test('transport errors and timeout never expose credential or personal text', async () => {
  await assert.rejects(makeReader(async () => { throw new Error('SECRET-PIN 1111111111118'); }).list(), code('transport_unavailable'));
  let abortSeen = false;
  const reader = makeReader(async (_url, { signal }) => new Promise(() => {
    signal.addEventListener('abort', () => { abortSeen = true; });
  }), { timeoutMs: 100 });
  await assert.rejects(reader.list(), code('timeout'));
  assert.equal(abortSeen, true);
});

test('timeout cancels a hanging body stream; late transport is not read after timeout', async () => {
  let cancelled = false;
  const reader = makeReader(async url => ({
    status: 200, url, redirected: false, headers: new Headers({ 'content-type': 'application/json' }),
    body: new ReadableStream({ pull() {}, cancel() { cancelled = true; } }),
  }), { timeoutMs: 100 });
  await assert.rejects(reader.list(), code('timeout'));
  assert.equal(cancelled, true);

  let resolveTransport, readBody = false;
  const lateReader = makeReader(async url => new Promise(resolve => {
    resolveTransport = () => resolve({
      status: 200, url, redirected: false, headers: new Headers({ 'content-type': 'application/json' }),
      get body() { readBody = true; return new ReadableStream(); },
    });
  }), { timeoutMs: 100 });
  await assert.rejects(lateReader.list(), code('timeout'));
  resolveTransport();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(readBody, false);
});
