// The per-photo crop only guides the local reader. Upload bytes are never replaced.
export function captureOptions(row,locked){
 const month=/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(row.period)?row.period:'';
 const period=locked?'':'<label class="mini">Altă lună pentru acest act<input type="month" min="2000-01" max="2099-12" data-capture-period="'+row.id+'" value="'+month+'"></label>';
 return locked&&!row.preview?'':'<details class="capture-options"><summary>Opțiuni pentru acest act</summary>'+period+(row.preview?'<button type="button" class="btn secondary small" data-capture-crop="'+row.id+'">'+(row.crop?'Modifică zona OCR':'Decupează / rotește pentru OCR')+'</button><div class="ocr-crop-tool" hidden></div>':'')+'</details>';
}
export function bindCaptureOptions(list,queue,form,isBusy){
 for(const input of list.querySelectorAll('[data-capture-period]')){
  input.onchange=()=>{
   const row=queue.find(x=>x.id===Number(input.dataset.capturePeriod));
   if(row&&!isBusy())row.period=input.value;
  };
 }
 for(const button of list.querySelectorAll('[data-capture-crop]')){
  const row=queue.find(x=>x.id===Number(button.dataset.captureCrop)),box=button.nextElementSibling;
  const live=()=>button.isConnected&&!isBusy()&&queue.includes(row);
  button.onclick=async()=>{
   if(!live())return;
   if(!box.hidden){row.release?.();box.hidden=true;return}
   box.hidden=false;button.disabled=true;
   try{
    const {mountOcrCrop}=await import('./ocr-crop-ui.js');
    const dispose=await mountOcrCrop(box,row.file,{live,onRead:({rotation,crop})=>{
     if(!live())return;
     row.rotation=rotation;row.crop=crop;form.elements.ocr.checked=true;
     row.release?.();box.hidden=true;button.textContent='Zonă salvată · OCR activat pentru lot';
    }});
    if(!live()){dispose?.();return}
    row.release=()=>{dispose?.();box.replaceChildren();row.release=null};
    box.querySelector('[data-crop-read]').textContent='Aplică pentru citirea locală';
   }catch{if(live())box.textContent='Imaginea nu poate fi prelucrată aici. Poți trimite originalul.'}
   finally{if(live())button.disabled=false}
  };
 }
}
