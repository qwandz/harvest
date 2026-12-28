// One shared public-pilot quota model. Private cabinets (including the original owner)
// have no new pilot quota; commercial plans are indicative until billing is implemented.
export const PILOT=Object.freeze({workspaces:20,clients:10,documents:100,bytes:75_000_000,bank:20,exports:20,actions:3000,signupPerDay:3});
export const PRICE_PLANS=Object.freeze([
 {id:'start',name:'Start',price:50,clients:10,description:'Pentru un contabil independent sau un cabinet mic.'},
 {id:'cabinet',name:'Cabinet',price:129,clients:35,description:'Pentru portofolii în creștere și mai multe firme de gestionat.'}
]);
export const isPilot=u=>u?.access_mode==='pilot';
export function pilotRestrictedPath(p,m){
 if(p==='/api/company-lookup'||p==='/api/registry/check')return true;
 if(p.startsWith('/api/mail-forward/')||p==='/api/mail-forward'&&m!=='GET')return true;
 if(p.startsWith('/api/mail-graph/')&&p!=='/api/mail-graph/status')return true;
 if(p==='/api/mail-inbox/file-graph')return true;
 if(p.startsWith('/api/connectors/')&&m!=='GET')return true;
 if(p.startsWith('/api/anaf-transport/')&&p!=='/api/anaf-transport/status')return true;
 if(p.startsWith('/api/anaf/')&&p!=='/api/anaf/status')return true;
 if(p.startsWith('/api/saga/')&&p!=='/api/saga/status')return true;
 return m!=='GET'&&/^\/api\/exports\/[a-f0-9-]+\/saga$/.test(p);
}
