import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
 inspectSaftSource,SaftSourceError,SAFT_SOURCE_NAMESPACE,SAFT_SCHEMA_TEST_NAMESPACE,SAFT_SOURCE_LIMITS
} from '../src/saft-source-model.js';

// Fully synthetic metadata fragments; these are intentionally NOT complete
// D406 documents, official fixtures, XSD-valid reports or taxpayer records.
const enc=s=>new TextEncoder().encode(s);
const CUI='12345678',scope={clientCui:CUI,reportPeriod:'2026-02'};
const dates='<SelectionStartDate>2026-02-01</SelectionStartDate><SelectionEndDate>2026-02-28</SelectionEndDate>';
const periods='<PeriodStart>2</PeriodStart><PeriodStartYear>2026</PeriodStartYear><PeriodEnd>2</PeriodEnd><PeriodEndYear>2026</PeriodEndYear>';
const source=({ns=SAFT_SOURCE_NAMESPACE,registration='RO12345678',criteria=dates,companyExtra='',headerExtra='',bodyExtra='',index='1',total='1'}={})=>
 '<?xml version="1.0" encoding="UTF-8"?>'+
 '<AuditFile xmlns="'+ns+'" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:example:synthetic https://never.example.invalid/schema.xsd">'+
 '<Header><AuditFileVersion>2.0</AuditFileVersion><AuditFileCountry>RO</AuditFileCountry><AuditFileDateCreated>2026-03-01</AuditFileDateCreated>'+
 '<Company><RegistrationNumber>'+registration+'</RegistrationNumber><Name>Synthetic private company name</Name>'+companyExtra+'</Company>'+
 '<DefaultCurrencyCode>RON</DefaultCurrencyCode><SelectionCriteria>'+criteria+'</SelectionCriteria>'+
 '<SegmentIndex>'+index+'</SegmentIndex><TotalSegmentsInsequence>'+total+'</TotalSegmentsInsequence>'+headerExtra+'</Header>'+
 '<MasterFiles><Customers><Customer><RegistrationNumber>99999999</RegistrationNumber></Customer></Customers></MasterFiles>'+
 '<GeneralLedgerEntries/><SourceDocuments/>'+bodyExtra+'</AuditFile>';
const inspect=(s,options=scope)=>inspectSaftSource(enc(s),options);
const code=k=>e=>e instanceof SaftSourceError&&e.code===k&&e.message.length<120;

test('SAF-T structural metadata is exact, scoped and bounded, not a fiscal or XSD validation result',async()=>{
 const raw=source({companyExtra:'<Contact><Email>private@example.invalid</Email></Contact><BankAccount><IBAN>XX00SYNTHETICSECRET</IBAN></BankAccount>'});
 const r=await inspect(raw);
 assert.equal(r.kind,'saft_d406_source');assert.equal(r.model_version,1);
 assert.equal(r.official_validation,'not_run');
 assert.equal(r.namespace,SAFT_SOURCE_NAMESPACE);assert.equal(r.byte_length,enc(raw).length);
 assert.equal(r.sha256,createHash('sha256').update(enc(raw)).digest('hex'));
 assert.equal(r.company_match,true);assert.equal(r.period_match,true);assert.equal(r.period_comparison_basis,'calendar_dates');
 assert.deepEqual(r.metadata,{audit_file_version:'2.0',audit_file_country:'RO',date_created:'2026-03-01',default_currency:'RON',
  segment_index:1,total_segments:1,period:{mode:'calendar_dates',start_date:'2026-02-01',end_date:'2026-02-28'},
  sections:{Header:1,MasterFiles:1,GeneralLedgerEntries:1,SourceDocuments:1}});
 assert.deepEqual(r.issues,[]);
 for(const secret of [CUI,'99999999','Synthetic private company name','private@example.invalid','XX00SYNTHETICSECRET','never.example.invalid','RegistrationNumber','<AuditFile'])assert.ok(!JSON.stringify(r).includes(secret));
 // Preserve exact byte provenance (even if BOM or formatting differ).
 const bom=new Uint8Array([239,187,191,...enc(raw)]),rb=await inspectSaftSource(bom,scope);
 assert.equal(rb.sha256,createHash('sha256').update(bom).digest('hex'));assert.notEqual(rb.sha256,r.sha256);
 assert.equal(rb.company_match,true);
});

test('arbitrary declared prefix and same-namespace aliases work; schema test namespace remains labelled',async()=>{
 let prefixed=source().replace('xmlns="'+SAFT_SOURCE_NAMESPACE+'"','xmlns:s="'+SAFT_SOURCE_NAMESPACE+'" xmlns:h="'+SAFT_SOURCE_NAMESPACE+'"').replace(/<(\/?)([A-Z][A-Za-z]+)(?=[\s/>])/g,'<$1s:$2');
 prefixed=prefixed.replace(/s:RegistrationNumber/g,'h:RegistrationNumber');
 const r=await inspect(prefixed);assert.equal(r.company_match,true);assert.equal(r.period_match,true);
 const other=await inspect(source({ns:SAFT_SCHEMA_TEST_NAMESPACE}));
 assert.equal(other.namespace,SAFT_SCHEMA_TEST_NAMESPACE);assert.ok(other.issues.includes('schema_test_namespace'));assert.equal(other.official_validation,'not_run');
 await assert.rejects(()=>inspect(source({ns:'urn:fake'})),code('root'));
 await assert.rejects(()=>inspect('<AuditFile><Header/></AuditFile>'),code('root'));
 await assert.rejects(()=>inspect(source().replace('xmlns:xsi','xmlns:evil="urn:evil" xmlns:xsi').replace('<Header>','<evil:Header>').replace('</Header>','</evil:Header>')),code('namespace'));
 await assert.rejects(()=>inspect(source().replace('<Customers>','<Customers xmlns="">')),code('namespace'));
 await assert.rejects(()=>inspect(source().replace('<Name>','<Name xmlns="'+SAFT_SCHEMA_TEST_NAMESPACE+'">')),code('namespace'));
});

test('metadata cannot come from lookalike descendants, ambiguous containers or duplicate scalars',async()=>{
 const missing=await inspect(source().replace('<RegistrationNumber>RO12345678</RegistrationNumber>',''));
 assert.equal(missing.company_match,null);assert.ok(missing.issues.includes('missing_registration'));
 const nested=await inspect(source({registration:'<Other>RO12345678</Other>'}));
 assert.equal(nested.company_match,null);assert.ok(nested.issues.includes('invalid_registration'));
 const dup=await inspect(source({companyExtra:'<RegistrationNumber>RO12345678</RegistrationNumber>'}));
 assert.equal(dup.company_match,null);assert.ok(dup.issues.includes('ambiguous_registration'));
 const company=await inspect(source({headerExtra:'<Company><RegistrationNumber>RO12345678</RegistrationNumber></Company>'}));
 assert.equal(company.company_match,null);assert.ok(company.issues.includes('ambiguous_company'));
 const duplicateHeader=await inspect(source({bodyExtra:'<Header/>'}));
 assert.equal(duplicateHeader.company_match,null);assert.equal(duplicateHeader.period_match,null);
 assert.equal(duplicateHeader.metadata.sections.Header,2);assert.ok(duplicateHeader.issues.includes('ambiguous_header'));
 const wrong=await inspect(source({registration:'RO12345679'}));
 assert.equal(wrong.company_match,false);assert.ok(wrong.issues.includes('company_mismatch'));
 const cnp=await inspect(source({registration:'1000000000000'}));
 assert.equal(cnp.company_match,null);assert.ok(cnp.issues.includes('invalid_registration'));assert.ok(!JSON.stringify(cnp).includes('1000000000000'));
 const escaped=await inspect(source({registration:'RO1234&#53;678'}));
 assert.equal(escaped.company_match,null);
 const comments=await inspect(source({registration:'RO1234<!--x-->5678'}));
 assert.equal(comments.company_match,null);
});

test('calendar date mode and literal accounting-period comparison do not conflate different modes',async()=>{
 const p=await inspect(source({criteria:periods}));
 assert.equal(p.period_match,true);assert.equal(p.period_comparison_basis,'accounting_period_numbers');
 assert.deepEqual(p.metadata.period,{mode:'accounting_period_numbers',start_period:2,start_year:2026,end_period:2,end_year:2026});
 const mixed=await inspect(source({criteria:dates+periods}));assert.equal(mixed.metadata.period,null);assert.equal(mixed.period_match,null);assert.ok(mixed.issues.includes('ambiguous_period_mode'));
 const incomplete=await inspect(source({criteria:'<PeriodStart>2</PeriodStart><PeriodEnd>2</PeriodEnd>'}));assert.equal(incomplete.period_match,null);assert.ok(incomplete.issues.includes('missing_start_year'));
 const duplicated=await inspect(source({criteria:dates+'<SelectionStartDate>2026-02-01</SelectionStartDate>'}));assert.equal(duplicated.period_match,null);assert.ok(duplicated.issues.includes('ambiguous_start_date'));
 const invalid=await inspect(source({criteria:dates.replace('2026-02-28','2026-02-29')}));assert.equal(invalid.period_match,null);assert.ok(invalid.issues.includes('invalid_end_date'));
 const reversed=await inspect(source({criteria:dates.replace('2026-02-01','2026-03-01')}));assert.equal(reversed.period_match,null);assert.ok(reversed.issues.includes('reversed_period'));
 const mismatch=await inspect(source(),{...scope,reportPeriod:'2026-03'});assert.equal(mismatch.period_match,false);assert.ok(mismatch.issues.includes('period_mismatch'));
 const leap=await inspect(source({criteria:dates.replaceAll('2026-02','2024-02').replace('02-28','02-29')}),{...scope,reportPeriod:'2024-02'});assert.equal(leap.period_match,true);
 const quarter=await inspect(source({criteria:'<SelectionStartDate>2026-01-01</SelectionStartDate><SelectionEndDate>2026-03-31</SelectionEndDate>'}),{...scope,reportPeriod:'2026-T1'});assert.equal(quarter.period_match,true);
 const year=await inspect(source({criteria:'<SelectionStartDate>2026-01-01</SelectionStartDate><SelectionEndDate>2026-12-31</SelectionEndDate>'}),{...scope,reportPeriod:'2026'});assert.equal(year.period_match,true);
 const half=await inspect(source({criteria:periods.replace('<PeriodStart>2','<PeriodStart>7').replace('<PeriodEnd>2','<PeriodEnd>12')}),{...scope,reportPeriod:'2026-S2'});assert.equal(half.period_match,true);
 const nonCalendar=await inspect(source({criteria:periods.replace('<PeriodEnd>2','<PeriodEnd>13')}));assert.equal(nonCalendar.period_match,null);assert.ok(nonCalendar.issues.includes('accounting_period_not_comparable'));
 assert.equal((await inspect(source(),{})).company_match,null);
});

test('segment and section observations are not completeness claims',async()=>{
 const r=await inspect(source({index:'2',total:'3',bodyExtra:'<MasterFiles/>'}));
 assert.ok(r.issues.includes('segmented_source'));assert.ok(r.issues.includes('duplicate_section_MasterFiles'));assert.equal(r.metadata.sections.MasterFiles,2);
 const wrong=await inspect(source({index:'4',total:'3'}));assert.ok(wrong.issues.includes('segment_out_of_range'));
 const missing=await inspect(source().replace('<SourceDocuments/>',''));assert.equal(missing.metadata.sections.SourceDocuments,0);
 const unsupported=await inspect(source({index:'text',total:'0'}));assert.equal(unsupported.metadata.segment_index,null);assert.equal(unsupported.metadata.total_segments,null);
});

test('invalid, oversized, non-UTF8 and unsafe XML fail closed with fixed errors',async()=>{
 await assert.rejects(()=>inspectSaftSource(new Uint8Array()),code('bytes'));
 await assert.rejects(()=>inspectSaftSource(new Uint8Array(SAFT_SOURCE_LIMITS.bytes+1)),code('bytes'));
 await assert.rejects(()=>inspectSaftSource(new Uint8Array([255,254,0,60])),code('encoding'));
 await assert.rejects(()=>inspectSaftSource(source()),code('bytes'));
 await assert.rejects(()=>inspect(source().replace('UTF-8','UTF-16')),code('xml'));
 await assert.rejects(()=>inspect('<!DOCTYPE AuditFile SYSTEM "https://never.example.invalid/private">'+source()),code('xml'));
 await assert.rejects(()=>inspect(source({registration:'&external;'})),code('xml'));
 await assert.rejects(()=>inspect(source().replace('</Header>','</Oops>')),code('xml'));
 await assert.rejects(()=>inspect(source()+'<Extra/>'),code('xml'));
 await assert.rejects(()=>inspect(source({bodyExtra:'<x>'.repeat(SAFT_SOURCE_LIMITS.depth+1)+'</x>'.repeat(SAFT_SOURCE_LIMITS.depth+1)})),code('xml'));
 await assert.rejects(()=>inspect(source({bodyExtra:'<x/>'.repeat(SAFT_SOURCE_LIMITS.nodes+1)})),code('xml'));
 await assert.rejects(()=>inspect(source({bodyExtra:'<x a="'+ 'x'.repeat(SAFT_SOURCE_LIMITS.tag)+'"/>'})),code('xml'));
 const hugeField=await inspect(source({registration:'1'.repeat(SAFT_SOURCE_LIMITS.scalar+1)}));assert.equal(hugeField.company_match,null);
});
