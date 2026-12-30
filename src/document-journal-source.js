import {documentMinor} from './approved-doc-evidence.js';
import {validDueDate} from './workflow.js';
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const rev=v=>typeof v==='string'&&/^(?:[a-f0-9]{32})?$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const sourceInput=b=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===3&&Object.keys(b).every(k=>['document_id','revision','digest'].includes(k))&&id(b.document_id)&&rev(b.revision)&&hash(b.digest);
export async function readJournalSource(env,u,h,client,document){
 const d=await h.first(env,'SELECT id,kind,status,data,bank_revision FROM documents WHERE workspace_id=? AND client_id=? AND id=?',u.workspace_id,client,document);
 if(!d)throw h.err(404,'Document inexistent în firma selectată.');
 let data;try{data=JSON.parse(d.data)}catch{throw h.err(409,'Datele actului nu sunt disponibile.')}
 const minor=documentMinor(data?.total);
 if(!['invoice','receipt','z'].includes(d.kind)||d.status!=='approved'||data?.currency!=='RON'||typeof data?.total!=='number'||!validDueDate(data?.date)||minor===null||minor<1||minor>9999999999||!rev(d.bank_revision))throw h.err(409,'Actul nu mai este eligibil: verifică aprobarea, data, totalul RON și starea exportului.');
 const existing=await h.first(env,"SELECT id,source_state FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? AND archived_at IS NULL AND (source_document_id=? OR legacy_source_document_id=?) ORDER BY id LIMIT 1",u.workspace_id,client,document,document);
 return {document_id:document,revision:d.bank_revision,digest:await h.sha(d.data),date:data.date,minor,existing:existing||null};
}
export const sourceProblem='Documentul sursă s-a modificat, a fost exportat sau are deja o ciornă activă. Arhivează ciorna existentă și pregătește una nouă după verificarea actului.';
