// Shared synthetic environment: the actual Worker over native local D1/R2.
// No remote resources, provider calls or production credentials are used.
import {createServer} from 'node:http';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {extname,join,normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import worker from '../../src/worker.js';

const root=fileURLToPath(new URL('../../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.wasm':'application/wasm','.txt':'text/plain; charset=utf-8'};
export const PASSWORD='Synthetic-browser-42',SECRET='synthetic-bootstrap-secret-42';

export async function openCabinet({origin='http://127.0.0.1:8127',env:extra={},beforeMigration,persist,migrate=true,bindings}={}){
 const {unstable_splitSqlQuery}=await import('wrangler');
 const mf=bindings?{dispose:async()=>{}}:new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'synthetic-cabinet-db'},r2Buckets:{FILES:'synthetic-cabinet-files',COPIES:'synthetic-cabinet-copies'},host:'127.0.0.1',port:0,...(persist?{resourcePersistencePath:persist}:{})}));
 const {DB,FILES,COPIES}=bindings??{DB:await mf.getD1Database('DB'),FILES:await mf.getR2Bucket('FILES'),COPIES:await mf.getR2Bucket('COPIES')};
 const env={DB,FILES,COPIES,BOOTSTRAP_SECRET:SECRET,TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5),ASSETS:{fetch:assets},...extra};
 try{
 if(migrate)for(const name of readdirSync(join(root,'migrations')).filter(n=>n.endsWith('.sql')).sort()){
  await beforeMigration?.(name,DB);
  await DB.batch(unstable_splitSqlQuery(readFileSync(join(root,'migrations',name),'utf8')).map(s=>DB.prepare(s)));
 }
 }catch(e){await mf.dispose();throw e}
 async function request(path,{method='GET',body,cookie,ip='192.0.2.10'}={}){
  const headers={Origin:origin,'CF-Connecting-IP':ip};if(cookie)headers.Cookie=cookie;
  if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
  return worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
 }
 async function call(path,{code=200,...options}={}){
  const r=await request(path,options);
  if(r.status!==code)throw Error((options.method||'GET')+' '+path+' → '+r.status+' (expected '+code+') '+(await r.text()).slice(0,300));
  return r;
 }
 const json=async(path,options)=>(await call(path,options)).json();
 const post=(path,body,cookie,code=200,ip)=>json(path,{method:'POST',body,cookie,code,ip});
 const session=r=>r.headers.get('set-cookie').split(';')[0];
 const enter=async(path,body,ip)=>session(await call(path,{method:'POST',body,ip}));
 return {mf,DB,FILES,COPIES,env,origin,request,call,json,post,enter,session,close:()=>mf.dispose()};
}

async function assets(req){
 const path=normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^\/+/,'')||'index.html';
 // The build copies public/ into dist/ unchanged; tests that run before a build read the same files from there.
 const file=['dist','public'].map(d=>({dir:join(root,d)+'/',at:join(root,d,path)})).find(f=>f.at.startsWith(f.dir)&&extname(f.at)&&existsSync(f.at))?.at;
 if(!file)return new Response('Not found',{status:404});
 return new Response(readFileSync(file),{headers:{'Content-Type':types[extname(file)]||'application/octet-stream'}});
}

/** Serves the built app and the Worker on one local port. `delay(path)` may hold a route. */
export async function serveCabinet(cabinet,{port=8127,delay=()=>0}={}){
 const server=createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const c of req)chunks.push(c);
   const path=req.url,wait=delay(path);if(wait)await new Promise(r=>setTimeout(r,wait));
   const headers=new Headers(Object.entries(req.headers).filter(([k])=>!['host','connection','content-length','transfer-encoding'].includes(k)));
   headers.set('CF-Connecting-IP','192.0.2.99');
   const r=await worker.fetch(new Request(cabinet.origin+path,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined}),cabinet.env);
   res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
  }catch(e){res.writeHead(500);res.end(String(e))}
 });
 await new Promise(r=>server.listen(port,'127.0.0.1',r));
 return {close:()=>new Promise(r=>{server.closeAllConnections();server.close(r)})};
}

/** Two workspaces: a private cabinet (owner, collaborator, client) and a foreign pilot. */
export async function seedCabinet(cab,{firms=3,period='2026-12'}={}){
 const {post,enter,json}=cab,sample=readFileSync(join(root,'test/sample-invoice.xml'));
 const owner=await enter('/setup',{workspace:'Cabinet Sintetic',name:'Ana Exemplu',username:'contabil',email:'contabil@example.invalid',secret:SECRET,password:PASSWORD,workspace_preset:'accountant'});
 const clients=[];
 for(let i=0;i<firms;i++)clients.push((await post('/clients',{name:i?'DEMO FIRMA '+String(i+1).padStart(2,'0')+' SRL':'DEMO CLIENT SRL',cui:String(87654321+i),email:'firma'+i+'@example.invalid'},owner,201)).client);
 const code=x=>new URL(x).hash.split('=')[1];
 const invite=await post('/invite',{client_id:clients[0].id,email:'client@example.invalid'},owner);
 const client=await enter('/invite/redeem',{code:code(invite.link),name:'Popescu Ana Maria',username:'client',password:PASSWORD},'192.0.2.21');
 const upload=async(cookie,firm,bytes,name,kind,extra={})=>{
  const f=new FormData();f.set('file',new File([bytes],name,{type:name.endsWith('.xml')?'application/xml':'image/png'}));f.set('kind',kind);f.set('client_id',firm);f.set('period',period);for(const [k,v]of Object.entries(extra))f.set(k,v);
  return json('/documents',{method:'POST',body:f,cookie,code:201});
 };
 const invoice=(await upload(client,clients[0].id,sample,'factura-demo.xml','invoice')).id;
 const png=n=>new Uint8Array([137,80,78,71,13,10,26,10,n]);
 const z=(await upload(client,clients[0].id,png(1),'raport-z.png','z',{raw_text:'RAPORT Z NR. 42\n26.12.2026\nTOTAL GENERAL: 121,00\nTOTAL FARA TVA: 100,00\nTOTAL TVA: 21,00\nNUMERAR: 20,00\nCARD: 101,00'})).id;
 const task=(await post('/tasks',{client_id:clients[0].id,period,title:'Extras bancar',note:'NOTA INTERNA',kind:'bank',due_date:'2027-01-07'},owner,201)).id;
 const foreign=await enter('/register',{username:'strain',workspace:'Cabinet Străin',name:'Alt Contabil',password:PASSWORD,password_confirmation:PASSWORD,pilot_ack:true},'192.0.2.22');
 const foreignClient=(await post('/clients',{name:'FIRMA STRAINA',cui:'87654321'},foreign,201)).client;
 return {owner,client,foreign,clients,foreignClient,invoice,z,task,upload,period,png};
}
