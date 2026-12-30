// Technical coverage, never a rule for when a taxpayer has to file.
export const reviewedThrough='2026-12-29';
export const periods=Object.freeze({
 vat:Object.freeze(['2025-08','2026-12']),
 payroll:Object.freeze(['2026-01','2026-11']),
 candidate:Object.freeze(['2026-01','2026-12'])
});
export function covers(key,month){
 const range=Object.hasOwn(periods,key)&&periods[key];
 return !!range&&typeof month==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(month)&&range[0]<=month&&month<=range[1];
}
export const ANAF_VALIDATOR_CODES=Object.freeze([
 'C168','D177','D181','D182','D183','D184','D212','D213','D214','D230','D390','D708','N015','N016','S1079'
]);
export const ANAF_PDF_CODES=Object.freeze([...ANAF_VALIDATOR_CODES,'DAC9']);
