import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANAF_FORM_PROFILES, ANAF_PREFLIGHT_LIMITS, preflightAnafDeclaration as inspect } from '../src/anaf-form-preflight.js';

// Synthetic header fixtures only. Intentionally not complete declarations,
// not valid examples for submission, and not real taxpayer identifiers.
const fakeCompany = '9999999999';
const profileFor = (form, v) => ANAF_FORM_PROFILES.find(p => p.form === form && (!v || p.namespaceVersion === v));
function doc(form, v, year, month, extra = '', body = '') {
  const p = profileFor(form, v);
  const period = form === 'D112' ? 'an_r="' + year + '" luna_r="' + month + '"' : 'an="' + year + '" luna="' + month + '"';
  const company = form === 'D112' ? '' : ' cui="' + fakeCompany + '"';
  const reportType = form === 'D394' ? ' tip_D394="L"' : '';
  return '<' + p.root + ' xmlns="' + p.namespace + '" ' + period + company + reportType + ' ' + extra + '>' + body + '</' + p.root + '>';
}
const vat = doc('D300', 'v12', 2026, '01');
const code = result => result.issues[0]?.code;

test('recognizes source-backed header only, even for deliberately incomplete form', () => {
  const r = inspect(vat, { expectedForm: 'D300', expectedCui: 'RO' + fakeCompany, expectedPeriod: '2026-01' });
  assert.equal(r.status, 'recognized');
  assert.equal(r.scope, 'structural-only');
  assert.equal(r.form, 'D300');
  assert.equal(r.period, '2026-01');
  assert.equal(r.cui, fakeCompany);
  assert.equal(r.profile.namespaceVersion, 'v12');
  assert.match(r.profile.evidence, /annex/);
  assert.ok(r.profile.sources.every(u => u.startsWith('https://static.anaf.ro/')));
  assert.deepEqual(r.issues, []);
  for (const key of ['valid', 'filed', 'accepted', 'filingReady', 'amount', 'xml']) assert.equal(Object.hasOwn(r, key), false);
});

test('uses strict root/namespace pairing, never name-only or schema-location inference', () => {
  const ns = profileFor('D300', 'v12').namespace;
  const prefixed = '<d:declaratie300 xmlns:d="' + ns + '" an="2026" luna="1" cui="' + fakeCompany + '"/>';
  assert.equal(inspect(prefixed).status, 'recognized');
  assert.equal(code(inspect(vat.replace(ns, ns + 'foo'))), 'unsupported-form');
  assert.equal(code(inspect(vat.replaceAll('declaratie300', 'declaratie390'))), 'unsupported-form');
  assert.equal(code(inspect('<declaratie300 an="2026" luna="1" cui="' + fakeCompany + '"/>')), 'unsupported-form');
  assert.equal(code(inspect('<wrapper>' + vat + '</wrapper>')), 'unsupported-form');
  const conflict = doc('D300', 'v12', 2026, 1, 'xmlns:x="http://www.w3.org/2001/XMLSchema-instance" x:schemaLocation="' + ns.replace('v12', 'v11') + ' anything.xsd"');
  assert.equal(code(inspect(conflict)), 'schema-hint-conflict');
  const hintOnly = doc('D300', 'v12', 2026, 1, 'xmlns:x="http://www.w3.org/2001/XMLSchema-instance" x:schemaLocation="' + ns + ' https://invalid.example/never-fetch"');
  assert.equal(inspect(hintOnly).status, 'recognized');
});

test('D300 profile windows follow ANAF listing, not guessed universal codes', () => {
  for (const [v, year, month] of [['v10', 2024, 5], ['v10', 2025, 7], ['v11', 2025, 8], ['v11', 2025, 12], ['v12', 2026, 1]]) {
    assert.equal(inspect(doc('D300', v, year, month)).status, 'recognized');
  }
  for (const [v, year, month] of [['v10', 2024, 4], ['v10', 2025, 8], ['v11', 2025, 7], ['v11', 2026, 1], ['v12', 2025, 12]]) {
    const r = inspect(doc('D300', v, year, month));
    assert.equal(r.status, 'unsupported');
    assert.equal(code(r), 'period-outside-profile');
  }
});

test('D100 header recognizes namespace but exact applicable release remains unknown', () => {
  const r = inspect(doc('D100', 'v2', 2026, 1));
  assert.equal(r.status, 'recognized');
  assert.equal(code(r), 'period-applicability-unknown');
  assert.equal(r.profile.publishedFrom, null);
  assert.equal(r.profile.publishedThrough, null);
  assert.equal(code(inspect(doc('D100', 'v2', 2010, 12))), 'period-missing-or-malformed');
});

test('D394 v4 and v5 have distinct reporting windows; D390 verified profile', () => {
  assert.equal(inspect(doc('D394', 'v4', 2022, 4)).status, 'recognized');
  assert.equal(inspect(doc('D394', 'v4', 2025, 7)).status, 'recognized');
  assert.equal(code(inspect(doc('D394', 'v4', 2025, 8))), 'period-outside-profile');
  assert.equal(code(inspect(doc('D394', 'v5', 2024, 1))), 'period-outside-profile');
  assert.equal(inspect(doc('D394', 'v5', 2025, 8)).status, 'recognized');
  assert.equal(code(inspect(doc('D394', 'v5', 2026, 12).replace('tip_D394="L"','tip_D394="T"'))), 'period-interval-not-comparable');
  assert.equal(inspect(doc('D390', 'v3', 2026, 1)).status, 'recognized');
});

test('historical D394 never treats a common terminal month as interval equivalence', () => {
  const monthly = doc('D394', 'v4', 2025, 6, 'cifR="1234567890123" cif_intocmit="2345678901234"');
  const options = {expectedForm:'D394', expectedPeriod:'2025-06', expectedCui:fakeCompany};
  assert.equal(inspect(monthly,options).status,'recognized');
  for (const type of ['T','S','A']) {
    const r=inspect(monthly.replace('tip_D394="L"','tip_D394="'+type+'"'),options);
    assert.equal(r.status,'unsupported');
    assert.equal(code(r),'period-interval-not-comparable');
    assert.equal(r.period,'2025-06');
  }
  assert.equal(code(inspect(monthly.replace(' tip_D394="L"',''),options)),'period-interval-unknown');
  assert.equal(code(inspect(monthly.replace('tip_D394="L"','tip_D394="?"'),options)),'period-interval-unknown');
  const r=inspect(monthly.replace('cui="'+fakeCompany+'"','cui="12345678"'),options);
  assert.equal(code(r),'expected-cui-mismatch');
  assert.equal(JSON.stringify(r).includes('1234567890123'),false);
  assert.equal(JSON.stringify(r).includes('2345678901234'),false);
});
test('D112 uses explicit reporting fields and one direct namespace-qualified employer CIF only', () => {
  const body = '<angajator cif="' + fakeCompany + '"/><asigurat cnp="1111111111111" cif="1111111111"/>';
  const payroll = doc('D112', 'v7', 2026, 1, 'cui="22222222"', body);
  const r = inspect(payroll);
  assert.equal(r.status, 'recognized');
  assert.equal(r.period, '2026-01');
  assert.equal(r.cui, fakeCompany);
  assert.equal(JSON.stringify(r).includes('1111111111111'), false);
  assert.equal(inspect(doc('D112', 'v6', 2025, 12, '', body)).status, 'recognized');
  assert.equal(code(inspect(doc('D112', 'v6', 2026, 1, '', body))), 'period-outside-profile');
  assert.equal(code(inspect(doc('D112', 'v7', 2026, 1, '', '<asigurat>' + body + '</asigurat>'))), 'company-identifier-missing-or-malformed');
  assert.equal(code(inspect(doc('D112', 'v7', 2026, 1, '', '<angajator xmlns="fake" cif="' + fakeCompany + '"/>'))), 'company-identifier-missing-or-malformed');
  assert.equal(code(inspect(doc('D112', 'v7', 2026, 1, '', body + '<angajator cif="' + fakeCompany + '"/>'))), 'company-identifier-missing-or-malformed');
  assert.equal(code(inspect(payroll.replace('an_r=', 'an='))), 'period-missing-or-malformed');
});

test('refuses individual fiscal identifiers and never echoes them in results', () => {
  const personal = '1111111111111';
  const d100 = doc('D100', 'v2', 2026, 1).replace(fakeCompany, personal);
  const d112 = doc('D112', 'v7', 2026, 1, '', '<angajator cif="' + personal + '"/>');
  for (const input of [d100, d112]) {
    const r = inspect(input);
    assert.equal(r.status, 'unsupported');
    assert.equal(code(r), 'personal-identifier-unsupported');
    assert.equal(r.cui, null);
    assert.equal(JSON.stringify(r).includes(personal), false);
  }
});

test('compares explicit period, company and form without guessing', () => {
  const r = inspect(vat, { expectedForm: 'D390', expectedPeriod: '2026-02', expectedCui: '1111111111' });
  assert.equal(r.status, 'rejected');
  assert.deepEqual(r.issues.map(i => i.code), ['expected-form-mismatch', 'expected-period-mismatch', 'expected-cui-mismatch']);
  assert.equal(code(inspect(vat.replace('luna="01"', 'luna="00"'))), 'period-missing-or-malformed');
  assert.equal(code(inspect(vat.replace('an="2026"', 'year="2026"'))), 'period-missing-or-malformed');
  assert.equal(code(inspect(vat.replace('cui="' + fakeCompany + '"', 'cif="' + fakeCompany + '"'))), 'company-identifier-missing-or-malformed');
  assert.equal(code(inspect(vat, { expectedCui: 12345678 })), 'invalid-expected-context');
  assert.equal(code(inspect(vat, { expectedPeriod: '2026-1' })), 'invalid-expected-context');
});

test('rejects unsafe and malformed XML, without echoing arbitrary input', () => {
  for (const x of [
    '<!DOCTYPE test [<!ENTITY steal SYSTEM "https://example.invalid/secret">]>' + vat,
    '<?xml-stylesheet href="https://example.invalid/style"?>' + vat,
    vat.replace(fakeCompany, '&steal;'),
    vat.replace(fakeCompany, '&#0;'),
    vat.replace('luna="01"', 'luna="01" luna="02"'),
    vat.replace('luna="01"', 'p:luna="01"'),
    vat.replace('luna="01"', 'xmlns:p="x" xmlns:q="x" p:a="1" q:a="2" luna="01"'),
    vat.replace('luna="01"', 'luna="01" bad="x<y"'),
    vat.replace('luna="01"', 'luna="01"bad="x"'),
    vat + vat,
    vat.slice(0, -1),
    vat.replace('</declaratie300>', '</foo>'),
    'text' + vat,
    vat + '\u0000'
  ]) {
    const r = inspect(x);
    assert.equal(r.status, 'rejected');
    assert.ok(['malformed-xml', 'unsafe-xml'].includes(code(r)), code(r));
    assert.equal(JSON.stringify(r).includes('example.invalid'), false);
  }
  const ordinary = '\uFEFF<?xml version="1.0" encoding="UTF-8"?> <!-- comment -->' +
    doc('D300', 'v12', 2026, 1, "den='Fictiv &amp; Co. > test'", '<![CDATA[<ignored>]]>');
  assert.equal(inspect(ordinary).status, 'recognized');
});

test('bounds input size, depth, element count, attributes and namespace bindings', () => {
  assert.equal(code(inspect('x'.repeat(ANAF_PREFLIGHT_LIMITS.bytes + 1))), 'xml-limit');
  assert.equal(code(inspect('é'.repeat(ANAF_PREFLIGHT_LIMITS.bytes / 2 + 1))), 'xml-limit');
  assert.equal(code(inspect('<x>'.repeat(ANAF_PREFLIGHT_LIMITS.depth + 1) + '</x>'.repeat(ANAF_PREFLIGHT_LIMITS.depth + 1))), 'xml-limit');
  assert.equal(code(inspect('<x>' + '<a/>'.repeat(ANAF_PREFLIGHT_LIMITS.elements) + '</x>')), 'xml-limit');
  const attrs = Array.from({ length: ANAF_PREFLIGHT_LIMITS.attributesPerElement + 1 }, (_, i) => ' a' + i + '="x"').join('');
  assert.equal(code(inspect('<x' + attrs + '/>')), 'xml-limit');
  const ns = Array.from({ length: ANAF_PREFLIGHT_LIMITS.namespaceBindings + 1 }, (_, i) => ' xmlns:p' + i + '="urn:x' + i + '"').join('');
  assert.equal(code(inspect('<x' + ns + '/>')), 'xml-limit');
});
