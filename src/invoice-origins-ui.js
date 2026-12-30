export async function showOrigins(panel,id,api){
 if(!panel)return;
 try{
  const {origin:r}=await api('/invoice-origins/'+encodeURIComponent(id));
  if(!panel.isConnected||!r)return;
  const title=document.createElement('strong'),detail=document.createElement('p');
  title.textContent=r.mail_id?'Aceeași factură · două surse':'Original ANAF';
  detail.textContent=[r.direction==='received'?'Primită':r.direction==='sent'?'Emisă':'',r.upload_id?'Încărcare '+r.upload_id:'','Descărcare '+r.download_id].filter(Boolean).join(' · ');
  panel.append(title,detail);
  for(const [href,label] of [['documents/'+encodeURIComponent(r.document_id)+'/file','Arhivă ZIP'],['invoice-origins/'+encodeURIComponent(r.document_id)+'/xml','XML din ZIP'],...(r.mail_id?[['documents/'+encodeURIComponent(r.mail_id)+'/file','XML din e-mail']]:[])]){
   const link=document.createElement('a');link.href='/api/'+href;link.className='btn secondary small';link.textContent=label;panel.append(link);
  }
  if(r.mail_id){
   const note=document.createElement('p');
   note.textContent='Fișierele XML sunt identice. Aprobă o singură dată. Ambele originale rămân disponibile.';panel.append(note);
  }
  panel.hidden=false;
 }catch{if(panel.isConnected){panel.textContent='Sursele nu au putut fi verificate. Redeschide factura.';panel.hidden=false}}
}
