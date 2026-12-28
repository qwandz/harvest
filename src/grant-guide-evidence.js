// Browser-local, deterministic lexical evidence finder for operator-pasted
// call-guide text. No I/O, no fetch, no model, no official-source verification.
// Each call's guide determines the actual conditions, documents and steps:
// https://commission.europa.eu/funding-tenders/how-eu-funding-works/eligibility-and-admissibility_en
// https://commission.europa.eu/funding-and-tenders/how-apply/application-process_en
// Original implementation, no third-party dependency or copied source.
export const GRANT_GUIDE_LIMITS=Object.freeze({chars:120000,lines:3000,candidates:40,quoteChars:500});
export const GRANT_GUIDE_ISSUES=Object.freeze({
 invalid_text:'Introdu textul ghidului; nu se acceptă fișiere sau alte tipuri de date.',
 empty_text:'Textul ghidului este gol.',
 text_limit:'Textul depășește limita de caractere.',
 line_limit:'Textul depășește limita de rânduri.',
 unsupported_control:'Textul conține caractere de control nesuportate.',
 long_lines_omitted:'Unele rânduri cu indicii sunt prea lungi pentru citat; consultă textul original.',
 candidate_limit:'Mai există rânduri candidate neafișate; restrânge fragmentul.'
});
// Intentionally limited cues, Romanian and English. These identify words or
// phrases in a line, not obligations, semantic categories, applicability,
// negation, or document types that are actually required. No normalization of
// the input is performed: original letters, accents, spacing and punctuation
// remain exact. The match location is expressed in JS UTF-16 offsets.
const documentCue=/(?<![\p{L}\p{N}_])(?:cerer(?:e|ea|i|ile)\s+de\s+finan[țţt]are|plan(?:ul)?\s+de\s+afaceri|situa[țţt]i(?:i|ile|a)\s+financiar[ăae]|document(?:e|ele|elor|ul|ului)?|documenta[țţt]i(?:e|a|ei)|declara[țţt]i(?:e|a|i|ile|ei)|certificat(?:e|ul|ele|ului|elor)?|anex(?:[ăa]|e|ele|ei|elor)|formular(?:e|ul|ele|ului|elor)?|bilan[țţt](?:ul|uri|urile)?|dov(?:ad[ăa]|ezi|ada|ezile)|supporting\s+documents?|application\s+forms?|business\s+plan|financial\s+statements?|documents?|declarations?|certificates?|annex(?:es)?|attachments?|templates?|forms?)(?![\p{L}\p{N}_])/giu;
const actionCue=/(?<![\p{L}\p{N}_])(?:se\s+(?:depun(?:e)?|[îi]ncarc[ăa]|completeaz[ăa]|semneaz[ăa]|transmit(?:e)?|anexeaz[ăa]|ata[șşt]eaz[ăa]|prezint[ăa]|[îi]nregistreaz[ăa]|verific[ăa])|(?:va|vor)\s+(?:depune|[îi]nc[ăa]rca|completa|semna|transmite|anexa|ata[șşt]a|prezenta|[îi]nregistra|verifica)|depunerea|[îi]nc[ăa]rcarea|completarea|semnarea|transmiterea|anexarea|ata[șşt]area|[îi]nregistrarea|submit(?:ted|ting|s)?|upload(?:ed|ing|s)?|complete(?:d|s)?|sign(?:ed|ing|s)?|provide(?:d|s)?|attach(?:ed|ing|es)?|register(?:ed|ing|s)?)(?![\p{L}\p{N}_])/giu;
const invalid=(code,line_count=0)=>({status:'invalid',issues:[code],line_count,matched_lines:0,candidates:[],omitted_long_lines:0,omitted_limit:0,complete:false});
const orderedMatches=line=>{
 const all=[];
 for(const [kind,rx] of [['document',documentCue],['action',actionCue]]){
  for(const m of line.matchAll(rx))all.push({kind,phrase:m[0],start:m.index,end:m.index+m[0].length});
 }
 return all.sort((a,b)=>a.start-b.start||a.end-b.end||(a.kind<b.kind?-1:a.kind>b.kind?1:0));
};
/**
 * Returns candidate lines only, including exact source quotes and phrase
 * offsets. Lines are 1-based, CRLF/CR/LF recognized; line endings excluded
 * from the quote. The input is not retained. Omission counts are explicit.
 * complete is ALWAYS false: heuristic search cannot establish completeness.
 * Callers must never use this output to mark conditions, eligibility, call
 * state, or deadline automatically. Operator confirms each selected quote and
 * its original guide reference (page/section/version) separately.
 */
export function extractGrantGuideEvidence(text){
 const lim=GRANT_GUIDE_LIMITS;
 if(typeof text!=='string')return invalid('invalid_text');
 if(text.length>lim.chars)return invalid('text_limit');
 if(!text.trim())return invalid('empty_text');
 // Reject controls that can hide or reorder displayed evidence; tabs and
 // conventional line endings remain literal and are not silently replaced.
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text))return invalid('unsupported_control');
 const lines=text.split(/\r\n|\r|\n/);
 if(lines.length>lim.lines)return invalid('line_limit',lines.length);
 const candidates=[];let matched_lines=0,omitted_long_lines=0,omitted_limit=0;
 for(let i=0;i<lines.length;i++){
  const quote=lines[i],matches=orderedMatches(quote);
  if(!matches.length)continue;
  matched_lines++;
  if(quote.length>lim.quoteChars){omitted_long_lines++;continue}
  if(candidates.length>=lim.candidates){omitted_limit++;continue}
  const line=i+1;
  candidates.push({id:'line-'+line,line,quote,matches,kinds:[...new Set(matches.map(m=>m.kind))]});
 }
 const issues=[];
 if(omitted_long_lines)issues.push('long_lines_omitted');
 if(omitted_limit)issues.push('candidate_limit');
 return {status:'ok',issues,line_count:lines.length,matched_lines,candidates,omitted_long_lines,omitted_limit,complete:false};
}
