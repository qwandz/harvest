// The reading code loads only when a photo is read. A tab kept open across a release, or a weak connection, can
// fail to load it. That is not an unreadable photo, and the browser's own message means nothing to an accountant.
export class OcrLoadError extends Error{
 constructor(cause){super('Citirea automată nu s-a putut încărca. Documentul este salvat, iar câmpurile completate rămân neschimbate. Încearcă din nou sau reîncarcă aplicația, care poate avea o versiune nouă. Poți completa și manual.',{cause});this.name='OcrLoadError'}
}
// Chrome remembers a file that failed until the page is reloaded and does not ask for it again. Its message names the
// file, so the second try uses a new address for the same file. WebKit names nothing and asks again by itself.
export function freshAddress(error,origin=globalThis.location?.origin){
 const url=String(error?.message||'').match(/https?:\/\/\S+\.m?js(?=$|[?\s])/)?.[0];
 return url&&origin&&new URL(url).origin===origin?url+'?again='+Date.now():null;
}
/** Loads a part of the reader, once more after a moment for a dropped connection. */
export async function loadOcrPart(load,wait=()=>new Promise(r=>setTimeout(r,600)),open=url=>import(/* @vite-ignore */url)){
 try{return await load()}catch(first){await wait();const url=freshAddress(first);try{return await (url?open(url):load())}catch(cause){throw new OcrLoadError(cause)}}
}
/** Our own messages are shown as written; engine and network errors never reach the screen. */
export const ocrFailure=e=>e instanceof OcrLoadError||e?.constructor===Error&&e.message?e.message:'Citirea automată nu a reușit. Verifică internetul și încearcă din nou, sau completează manual din original.';
export function mountOcrLoadRecovery(container,{onRetry,onReload}){
 container.querySelector('.ocr-load-action')?.remove();
 const box=document.createElement('section'),title=document.createElement('strong'),controls=document.createElement('div');
 box.className='ocr-recovery-action ocr-load-action';title.textContent='Documentul nu a fost citit.';controls.className='ocr-recovery-controls';
 for(const [text,run,cls] of [['Încearcă din nou',onRetry,'btn'],['Reîncarcă aplicația',onReload,'btn secondary']]){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;b.onclick=run;controls.append(b)}
 box.append(title,controls);container.prepend(box);
}
