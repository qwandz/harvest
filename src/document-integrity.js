// A damaged legacy JSON row must not blank the portfolio or fabricate fields.
export function documentData(raw){
 try{const value=JSON.parse(raw);return value&&typeof value==='object'&&!Array.isArray(value)?value:null}catch{return null}
}
// CASE guarantees json_type is never called with malformed JSON.
export const documentDataValid=(alias='d')=>"(CASE WHEN json_valid("+alias+".data) THEN json_type("+alias+".data)='object' ELSE 0 END)";
