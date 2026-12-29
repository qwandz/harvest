// Local, deliberately partial declaration header preflight. Never a submission,
// filing-readiness, official validator, XSD or tax calculation result.
// Source profiles record inspected public source documents, not copied schemas.
const BASE = 'https://static.anaf.ro/static/10/Anaf/Declaratii_R/';
const APP = BASE + 'AplicatiiDec/';
const profile = (form, root, namespace, namespaceVersion, evidence, file, from, through, extra = {}) =>
  Object.freeze({ form, root, namespace, namespaceVersion, evidence,
    sources: Object.freeze([BASE + form.slice(1) + '.html', APP + file]),
    publishedFrom: from, publishedThrough: through, ...extra });

export const ANAF_FORM_PROFILES = Object.freeze([
  // D100 listing reuses this schema across releases and mixes applicability dates.
  // The exact applicable release for a reporting period is NOT established.
  profile('D100', 'declaratie100', 'mfp:anaf:dgti:d100:declaratie:v2', 'v2',
    'XSD header', 'd100_24022022.xsd', null, null, { yearMin: 2011, yearMax: 2100 }),
  // D112 namespace revisions may be reused by multiple distinct XSDs.
  profile('D112', 'declaratieUnica', 'mfp:anaf:dgti:declaratie_unica:declaratie:v6', 'v6',
    'XSD header', 'd112_10102024.xsd', '2024-09', '2025-12', { yearMin: 2011, yearMax: 2100 }),
  profile('D112', 'declaratieUnica', 'mfp:anaf:dgti:declaratie_unica:declaratie:v7', 'v7',
    'XSD header', 'd112_0726_140826.xsd', '2026-01', null, { yearMin: 2011, yearMax: 2100,
      sources: Object.freeze([BASE + '112.html', APP + 'd112_06082026.xsd', APP + 'd112_0726_140826.xsd']) }),
  // These D300 namespaces and fields are from ANAF's annexes. The portal's
  // period windows are recorded separately; notably v12's annex retains
  // the old Aug 2025 header while the listing explicitly starts Jan 2026.
  profile('D300', 'declaratie300', 'mfp:anaf:dgti:d300:declaratie:v10', 'v10',
    'ANAF annex header', 'structura_D300_v9.0.0_07052023.pdf', '2024-05', '2025-07'),
  profile('D300', 'declaratie300', 'mfp:anaf:dgti:d300:declaratie:v11', 'v11',
    'ANAF annex header', 'structura_D300_v11.0.0_03092025.pdf', '2025-08', '2025-12'),
  profile('D300', 'declaratie300', 'mfp:anaf:dgti:d300:declaratie:v12', 'v12',
    'ANAF annex header', 'structura_D300_v12.0.0_10022026.pdf', '2026-01', null),
  profile('D390', 'declaratie390', 'mfp:anaf:dgti:d390:declaratie:v3', 'v3',
    'XSD header', 'd390_12022021.xsd', '2020-02', null, { yearMin: 2017, yearMax: 2100 }),
  // Direct ANAF download on 29 Dec 2026: v5 schema compiles offline.
  // This still recognizes headers only, not complete XSD or tax validity.
  profile('D394', 'declaratie394', 'mfp:anaf:dgti:d394:declaratie:v4', 'v4',
    'XSD header (historical)', 'd394_20220510.xsd', '2022-04', '2025-07', { yearMin: 2016, yearMax: 2100 }),
  profile('D394', 'declaratie394', 'mfp:anaf:dgti:d394:declaratie:v5', 'v5',
    'XSD header', 'd394_20250917.xml', '2025-08', null, { yearMin: 2016, yearMax: 2100 })
]);

export const ANAF_PREFLIGHT_LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, depth: 64, elements: 50000, attributesPerElement: 512, namespaceBindings: 64, nameLength: 128 });
const XSI = 'http://www.w3.org/2001/XMLSchema-instance';
const XML = 'http://www.w3.org/XML/1998/namespace';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const ws = /[ \t\r\n]/;
const qname = /[A-Za-z_][A-Za-z0-9_.-]*(?::[A-Za-z_][A-Za-z0-9_.-]*)?/y;
const badChar = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/u;
const declaration = /^<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(?:"1\.0"|'1\.0')(?:[ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(?:"[Uu][Tt][Ff]-8"|'[Uu][Tt][Ff]-8'))?(?:[ \t\r\n]+standalone[ \t\r\n]*=[ \t\r\n]*(?:"(?:yes|no)"|'(?:yes|no)'))?[ \t\r\n]*\?>/;
const splitName = name => name.includes(':') ? name.split(':') : ['', name];
const isCompanyCui = value => typeof value === 'string' && /^[1-9][0-9]{1,9}$/.test(value);
const isPeriod = value => typeof value === 'string' && /^[1-9][0-9]{3}-(?:0[1-9]|1[0-2])$/.test(value);
const cleanExpectedCui = value => typeof value === 'string' ? value.trim().replace(/^RO/i, '') : '';
class ScanError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new ScanError(code); };
function checkReferences(value) {
  const ref = /&(?:amp|lt|gt|apos|quot|#([0-9]{1,8})|#x([0-9A-Fa-f]{1,6}));/y;
  for (let i = value.indexOf('&'); i !== -1; i = value.indexOf('&', ref.lastIndex)) {
    ref.lastIndex = i;
    const m = ref.exec(value);
    if (!m) fail('unsafe-xml');
    if (m[1] || m[2]) {
      const n = m[1] ? Number(m[1]) : parseInt(m[2], 16);
      if (!(n === 9 || n === 10 || n === 13 || n >= 0x20 && n <= 0xd7ff || n >= 0xe000 && n <= 0xfffd || n >= 0x10000 && n <= 0x10ffff)) fail('malformed-xml');
    }
  }
}
// A conservative scanner for a bounded, simple XML 1.0 subset (ASCII QNames,
// optional UTF-8 declaration, no DTD, no external entities, no processing
// instructions). Never resolves schemas, evaluates entities, or builds a
// declaration DOM. Only retain root attributes and one direct employer CIF.
// Legal XML outside this subset can be refused; this isn't a general XML parser.
function scan(xml) {
  if (typeof xml !== 'string' || !xml.length) fail('malformed-xml');
  if (xml.length > ANAF_PREFLIGHT_LIMITS.bytes || new TextEncoder().encode(xml).length > ANAF_PREFLIGHT_LIMITS.bytes) fail('xml-limit');
  if (badChar.test(xml)) fail('malformed-xml');
  let i = xml.charCodeAt(0) === 0xfeff ? 1 : 0;
  if (xml.startsWith('<?xml', i)) {
    const m = declaration.exec(xml.slice(i, i + 256));
    if (!m) fail('unsafe-xml');
    i += m[0].length;
  }
  let root = null, employer = null, employerCount = 0, count = 0;
  const stack = [];
  const skipWs = () => { while (i < xml.length && ws.test(xml[i])) i++; };
  const readName = () => {
    qname.lastIndex = i;
    const m = qname.exec(xml);
    if (!m) fail('malformed-xml');
    if (m[0].length > ANAF_PREFLIGHT_LIMITS.nameLength) fail('xml-limit');
    i = qname.lastIndex;
    return m[0];
  };
  while (i < xml.length) {
    if (xml[i] !== '<') {
      const end = xml.indexOf('<', i);
      const value = xml.slice(i, end < 0 ? xml.length : end);
      if ((!stack.length && /[^ \t\r\n]/.test(value)) || value.includes(']]>')) fail('malformed-xml');
      checkReferences(value);
      i = end < 0 ? xml.length : end;
      continue;
    }
    if (xml.startsWith('<!--', i)) {
      const end = xml.indexOf('-->', i + 4);
      if (end < 0 || xml.slice(i + 4, end).includes('--') || xml[end - 1] === '-') fail('malformed-xml');
      i = end + 3; continue;
    }
    if (xml.startsWith('<![CDATA[', i)) {
      const end = xml.indexOf(']]>', i + 9);
      if (!stack.length || end < 0) fail('malformed-xml');
      i = end + 3; continue;
    }
    if (xml.startsWith('<!', i) || xml.startsWith('<?', i)) fail('unsafe-xml');
    if (xml.startsWith('</', i)) {
      i += 2;
      const tag = readName();
      skipWs();
      if (xml[i++] !== '>' || stack.pop()?.tag !== tag) fail('malformed-xml');
      continue;
    }
    if (!stack.length && root) fail('malformed-xml');
    if (++count > ANAF_PREFLIGHT_LIMITS.elements || stack.length + 1 > ANAF_PREFLIGHT_LIMITS.depth) fail('xml-limit');
    i++;
    const tag = readName();
    const attrs = new Map();
    let empty = false;
    while (i < xml.length) {
      const before = i;
      skipWs();
      if (xml.startsWith('/>', i)) { i += 2; empty = true; break; }
      if (xml[i] === '>') { i++; break; }
      if (before === i) fail('malformed-xml');
      const name = readName();
      if (attrs.has(name)) fail('malformed-xml');
      if (attrs.size >= ANAF_PREFLIGHT_LIMITS.attributesPerElement) fail('xml-limit');
      skipWs();
      if (xml[i++] !== '=') fail('malformed-xml');
      skipWs();
      const quote = xml[i++];
      if (quote !== '"' && quote !== "'") fail('malformed-xml');
      const end = xml.indexOf(quote, i);
      if (end < 0) fail('malformed-xml');
      const value = xml.slice(i, end);
      if (value.includes('<')) fail('malformed-xml');
      checkReferences(value);
      attrs.set(name, value);
      i = end + 1;
    }
    if (xml[i - 1] !== '>') fail('malformed-xml');

    const ns = new Map(stack.at(-1)?.ns ?? [['xml', XML]]);
    for (const [name, value] of attrs) {
      if (name !== 'xmlns' && !name.startsWith('xmlns:')) continue;
      const prefix = name === 'xmlns' ? '' : name.slice(6);
      if (prefix === 'xmlns' || value === XMLNS || (prefix === 'xml') !== (value === XML) ||
          prefix && !value || /[& \t\r\n]/.test(value)) fail('malformed-xml');
      ns.set(prefix, value);
      if (ns.size > ANAF_PREFLIGHT_LIMITS.namespaceBindings) fail('xml-limit');
    }
    const [prefix, local] = splitName(tag);
    if (prefix && (!ns.has(prefix) || prefix === 'xmlns')) fail('malformed-xml');
    const namespace = ns.get(prefix) ?? '';
    const expanded = new Set();
    let schemaLocation = null;
    for (const [name, value] of attrs) {
      if (name === 'xmlns' || name.startsWith('xmlns:')) continue;
      const [p, l] = splitName(name);
      if (p && !ns.has(p)) fail('malformed-xml');
      const uri = p ? ns.get(p) : '';
      const key = uri + ' ' + l;
      if (expanded.has(key)) fail('malformed-xml');
      expanded.add(key);
      if (uri === XSI && l === 'schemaLocation') schemaLocation = value;
    }
    if (!root) root = { local, namespace, attrs, schemaLocation };
    else if (stack.length === 1 && local === 'angajator' && namespace === root.namespace) {
      employerCount++;
      employer = attrs.get('cif') ?? null;
    }
    if (!empty) stack.push({ tag, ns });
  }
  if (!root || stack.length) fail('malformed-xml');
  return { root, employer, employerCount };
}

const MESSAGES = Object.freeze({
  'malformed-xml': 'XML is malformed or outside the supported XML subset.',
  'unsafe-xml': 'XML declarations, processing instructions or entity syntax outside the safe subset are not supported.',
  'xml-limit': 'XML exceeds the local preflight size or complexity limit.',
  'unsupported-form': 'Root and namespace do not match a covered ANAF form profile.',
  'schema-hint-conflict': 'The XML schema-location hint does not include the recognized root namespace.',
  'period-missing-or-malformed': 'The explicit reporting year/month is missing or malformed.',
  'period-outside-profile': 'This reporting period is outside the documented coverage of this namespace profile.',
  'period-interval-not-comparable': 'The explicit D394 reporting type is non-monthly; a common terminal month does not establish interval equivalence.',
  'period-interval-unknown': 'The D394 reporting type is missing or unsupported; monthly interval equivalence cannot be established.',
  'period-applicability-unknown': 'The exact applicable schema release for this period is not established.',
  'personal-identifier-unsupported': 'A 13-digit individual fiscal identifier is outside this company-only preflight.',
  'company-identifier-missing-or-malformed': 'The explicit company fiscal identifier is missing, ambiguous or malformed.',
  'expected-form-mismatch': 'The recognized form differs from the expected form.',
  'expected-period-mismatch': 'The explicit reporting period differs from the expected reporting period.',
  'expected-cui-mismatch': 'The explicit company fiscal identifier differs from the expected company.',
  'invalid-expected-context': 'The requested comparison context is malformed.'
});
const issue = code => ({ code, message: MESSAGES[code] });
// The only recognized fields are form namespace, explicit period and company
// identifier. No XSD validation, checksum, tax arithmetic, field completeness,
// eligibility, signature, PDF extraction, receipt, submission or acceptance.
export function preflightAnafDeclaration(xml, options = {}) {
  const result = { status: 'rejected', scope: 'structural-only', form: null, profile: null, period: null, cui: null, issues: [] };
  const finish = (status, code) => {
    result.status = status;
    if (code) result.issues.push(issue(code));
    return result;
  };
  if (!options || typeof options !== 'object' || Array.isArray(options)) return finish('rejected', 'invalid-expected-context');
  const { expectedForm, expectedCui, expectedPeriod } = options;
  if (expectedForm != null && (typeof expectedForm !== 'string' || !/^[DA]\d{3,4}$/.test(expectedForm)) ||
      expectedCui != null && !isCompanyCui(cleanExpectedCui(expectedCui)) ||
      expectedPeriod != null && !isPeriod(expectedPeriod)) return finish('rejected', 'invalid-expected-context');
  let parsed;
  try { parsed = scan(xml); } catch (e) { return finish('rejected', e instanceof ScanError ? e.code : 'malformed-xml'); }
  const { root, employer, employerCount } = parsed;
  const p = ANAF_FORM_PROFILES.find(p => p.root === root.local && p.namespace === root.namespace);
  if (!p) return finish('unsupported', 'unsupported-form');
  result.form = p.form;
  result.profile = p;
  if (root.schemaLocation !== null) {
    const hints = root.schemaLocation.trim().split(/[ \t\r\n]+/);
    if (hints.length % 2 || !hints.some((h, i) => i % 2 === 0 && h === p.namespace)) return finish('unsupported', 'schema-hint-conflict');
  }
  const payroll = p.form === 'D112';
  const year = root.attrs.get(payroll ? 'an_r' : 'an');
  const month = root.attrs.get(payroll ? 'luna_r' : 'luna');
  if (typeof year !== 'string' || !/^[1-9]\d{3}$/.test(year) || typeof month !== 'string' || !/^(?:0?[1-9]|1[0-2])$/.test(month) ||
      p.yearMin && Number(year) < p.yearMin || p.yearMax && Number(year) > p.yearMax) return finish('rejected', 'period-missing-or-malformed');
  result.period = year + '-' + month.padStart(2, '0');
  const explicitCui = payroll ? (employerCount === 1 ? employer : null) : root.attrs.get('cui');
  if ((payroll || p.form === 'D100') && typeof explicitCui === 'string' && /^[1-9]\d{12}$/.test(explicitCui)) return finish('unsupported', 'personal-identifier-unsupported');
  if (!isCompanyCui(explicitCui)) return finish('rejected', 'company-identifier-missing-or-malformed');
  result.cui = explicitCui;
  if (expectedForm != null && expectedForm !== result.form) result.issues.push(issue('expected-form-mismatch'));
  // D394 records a terminal year/month separately from its explicit interval type.
  // Never equate a quarterly, half-yearly or annual XML with a monthly record.
  const d394Type = p.form === 'D394' ? root.attrs.get('tip_D394') : null;
  if (expectedPeriod != null && (p.form !== 'D394' || d394Type === 'L') && expectedPeriod !== result.period) result.issues.push(issue('expected-period-mismatch'));
  if (expectedCui != null && cleanExpectedCui(expectedCui) !== result.cui) result.issues.push(issue('expected-cui-mismatch'));
  if (result.issues.length) return finish('rejected');
  if (p.publishedFrom && result.period < p.publishedFrom || p.publishedThrough && result.period > p.publishedThrough) return finish('unsupported', 'period-outside-profile');
  if (p.form === 'D394' && d394Type !== 'L') return finish('unsupported', ['T','S','A'].includes(d394Type) ? 'period-interval-not-comparable' : 'period-interval-unknown');
  if (!p.publishedFrom) result.issues.push(issue('period-applicability-unknown'));
  return finish('recognized');
}
