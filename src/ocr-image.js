// Bounded local image processing. No OCR image or crop is sent to a service.
export const OCR_IMAGE_LIMIT=8_000_000;
export const OCR_MAX_EDGE=4000;
export function ocrDimensions(w,h,upscale=true){if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1)throw Error('Imagine invalidă.');const scale=Math.min(upscale?Math.max(1,Math.min(2,1800/Math.max(w,h))):1,OCR_MAX_EDGE/Math.max(w,h),Math.sqrt(OCR_IMAGE_LIMIT/(w*h)));return {width:Math.max(1,Math.floor(w*scale)),height:Math.max(1,Math.floor(h*scale))}}
export function cropBounds(w,h,crop){if(!crop)return{x:0,y:0,width:w,height:h};const {x,y,width,height}=crop;if(![x,y,width,height].every(Number.isFinite)||x<0||y<0||width<=0||height<=0||x+width>1.00001||y+height>1.00001)throw Error('Decupare invalidă.');const left=Math.floor(x*w),top=Math.floor(y*h),right=Math.min(w,Math.ceil((x+width)*w)),bottom=Math.min(h,Math.ceil((y+height)*h));if(right-left<20||bottom-top<20)throw Error('Selectează o zonă mai mare.');return{x:left,y:top,width:right-left,height:bottom-top};}
const luminance=(r,g,b)=>(77*r+150*g+29*b)>>8;
export function grayPixels(rgba){const out=new Uint8Array(rgba.length/4);for(let i=0,j=0;i<rgba.length;i+=4,j++)out[j]=luminance(rgba[i],rgba[i+1],rgba[i+2]);return out;}
// Bright local background estimated from tile histograms. Preserve gray levels
// rather than hard binarising faint thermal print; bilinear interpolation avoids seams.
export function normalizeShadow(gray,w,h){
 if(gray.length!==w*h||w<1||h<1||w*h>OCR_IMAGE_LIMIT)throw Error('Dimensiune OCR invalidă.');
 const size=Math.max(24,Math.round(Math.max(w,h)/32)),nx=Math.ceil(w/size),ny=Math.ceil(h/size),bg=new Float32Array(nx*ny),hist=new Uint32Array(256);
 for(let gy=0;gy<ny;gy++)for(let gx=0;gx<nx;gx++){hist.fill(0);let n=0;for(let y=gy*size;y<Math.min(h,(gy+1)*size);y+=2)for(let x=gx*size;x<Math.min(w,(gx+1)*size);x+=2){hist[gray[y*w+x]]++;n++;}let sum=0,p=255;for(;p>0;p--){sum+=hist[p];if(sum>=n*.22)break;}bg[gy*nx+gx]=Math.max(72,p);}
 const out=new Uint8Array(gray.length);for(let y=0;y<h;y++){const fy=Math.max(0,Math.min(ny-1,y/size-.5)),y0=Math.floor(fy),y1=Math.min(ny-1,y0+1),dy=fy-y0;for(let x=0;x<w;x++){const fx=Math.max(0,Math.min(nx-1,x/size-.5)),x0=Math.floor(fx),x1=Math.min(nx-1,x0+1),dx=fx-x0;const top=bg[y0*nx+x0]*(1-dx)+bg[y0*nx+x1]*dx,bot=bg[y1*nx+x0]*(1-dx)+bg[y1*nx+x1]*dx,b=top*(1-dy)+bot*dy,v=gray[y*w+x];out[y*w+x]=Math.max(0,Math.min(255,Math.round(255-(b-v)*255/Math.max(96,b)*1.30)));}}
 return out;
}
// Projection profile over horizontal text rows, on a small downsample. Only
// apply a small rotation when the profile improves substantially over zero.
export function estimateSkew(gray,w,h){
 if(gray.length!==w*h||w<70||h<70||w*h>900000)return 0;let mean=0;for(const value of gray)mean+=value;mean/=gray.length;const cutoff=Math.max(25,Math.min(195,mean-30)),points=[];
 for(let y=5;y<h-5;y+=2)for(let x=5;x<w-5;x+=2){const p=gray[y*w+x];if(p<cutoff&&gray[(y-3)*w+x]-p>25)points.push([x-w/2,y-h/2]);}
 if(points.length<70||points.length>w*h*.1)return 0;
 // Sharp steps between neighbouring rows mean the text lines are level. Counting ink per row alone barely changes with a tilt.
 const score=angle=>{const t=Math.tan(angle*Math.PI/180),rows=new Float64Array(Math.ceil((h+w*.20)/2)+4),offset=rows.length;for(const [x,y] of points){const pos=(y-x*t+offset)/2,n=Math.floor(pos),f=pos-n;if(n>=0&&n+1<rows.length){rows[n]+=1-f;rows[n+1]+=f}}let value=0;for(let i=1;i<rows.length;i++)value+=(rows[i]-rows[i-1])**2;return value};
 const base=score(0);let best=0,bestScore=base;for(let a=-9;a<=9;a+=.5){if(a===0)continue;const s=score(a);if(s>bestScore){bestScore=s;best=a}}return Math.abs(best)>=1&&Math.abs(best)<9&&bestScore>base*1.25?best:0;
}
export function newCanvas(w,h){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;}
export function rotateCanvas(source,degrees){const rotation=degrees*Math.PI/180,c=Math.abs(Math.cos(rotation)),s=Math.abs(Math.sin(rotation)),w=Math.ceil(source.width*c+source.height*s),h=Math.ceil(source.width*s+source.height*c),dim=ocrDimensions(w,h,false),out=newCanvas(dim.width,dim.height),ctx=out.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);ctx.translate(out.width/2,out.height/2);ctx.scale(out.width/w,out.height/h);ctx.rotate(rotation);ctx.drawImage(source,-source.width/2,-source.height/2);return out}
export async function decodeImage(file){let bitmap,url;try{try{bitmap=await createImageBitmap(file)}catch{url=URL.createObjectURL(file);bitmap=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Imaginea nu poate fi citită pe acest dispozitiv.'));img.src=url})}return {image:bitmap,close(){bitmap?.close?.();if(url)URL.revokeObjectURL(url)}};}catch(e){if(url)URL.revokeObjectURL(url);throw e}}
export async function imageCanvas(file,{crop=null,rotation=0,upscale=true}={}){if(![0,90,180,270].includes(rotation))throw Error('Rotire invalidă.');const decoded=await decodeImage(file);try{const image=decoded.image,w=image.width||image.naturalWidth,h=image.height||image.naturalHeight,b=cropBounds(w,h,crop),dim=ocrDimensions(b.width,b.height,upscale),canvas=newCanvas(dim.width,dim.height),ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingQuality='high';ctx.drawImage(image,b.x,b.y,b.width,b.height,0,0,canvas.width,canvas.height);if(rotation){const out=rotateCanvas(canvas,rotation);canvas.width=canvas.height=1;return out}return canvas;}finally{decoded.close()}}
export function skewCorrected(source){const scale=Math.min(1,800/Math.max(source.width,source.height)),w=Math.max(1,Math.floor(source.width*scale)),h=Math.max(1,Math.floor(source.height*scale)),sample=newCanvas(w,h),ctx=sample.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,w,h);const gray=grayPixels(ctx.getImageData(0,0,w,h).data),angle=estimateSkew(gray,w,h);sample.width=sample.height=1;return angle?rotateCanvas(source,-angle):source;}
export function enhancedCanvas(source){const out=newCanvas(source.width,source.height),ctx=out.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0);const data=ctx.getImageData(0,0,out.width,out.height),gray=normalizeShadow(grayPixels(data.data),out.width,out.height);for(let i=0,j=0;i<data.data.length;i+=4,j++){data.data[i]=data.data[i+1]=data.data[i+2]=gray[j];data.data[i+3]=255}ctx.putImageData(data,0,0);return out}

// Faint thermal printing in a cast shadow needs local, not global, contrast.
// Separable rolling mean avoids a large integral image and retains the native pixels.
export function localPrintContrast(gray,w,h){
 if(gray.length!==w*h||w*h>OCR_IMAGE_LIMIT||w<1||h<1)throw Error('Dimensiune OCR invalidă.');
 const radius=Math.max(7,Math.min(52,Math.round(h*.0125))),span=radius*2+1,rows=new Float32Array(w*h),out=new Uint8ClampedArray(w*h);
 const clamp=(n,max)=>Math.max(0,Math.min(max,n));
 for(let y=0;y<h;y++){const off=y*w;let sum=0;for(let i=-radius;i<=radius;i++)sum+=gray[off+clamp(i,w-1)];for(let x=0;x<w;x++){rows[off+x]=sum/span;sum+=gray[off+clamp(x+radius+1,w-1)]-gray[off+clamp(x-radius,w-1)];}}
 for(let x=0;x<w;x++){let sum=0;for(let i=-radius;i<=radius;i++)sum+=rows[clamp(i,h-1)*w+x];for(let y=0;y<h;y++){const i=y*w+x;out[i]=220+(gray[i]-sum/span)*2.5;sum+=rows[clamp(y+radius+1,h-1)*w+x]-rows[clamp(y-radius,h-1)*w+x];}}
 return out;
}
export function thermalPrintCanvas(source,focus=null){
 const b=cropBounds(source.width,source.height,focus),native=newCanvas(b.width,b.height),ctx=native.getContext('2d',{willReadFrequently:true});
 try{ctx.drawImage(source,b.x,b.y,b.width,b.height,0,0,b.width,b.height);const data=ctx.getImageData(0,0,b.width,b.height),gray=localPrintContrast(grayPixels(data.data),b.width,b.height);for(let i=0,j=0;i<data.data.length;i+=4,j++){data.data[i]=data.data[i+1]=data.data[i+2]=gray[j];data.data[i+3]=255;}ctx.putImageData(data,0,0);
 const dim=ocrDimensions(Math.round(b.width*1.5),Math.round(b.height*1.2),false),out=newCanvas(dim.width,dim.height),oc=out.getContext('2d');oc.imageSmoothingQuality='high';oc.drawImage(native,0,0,dim.width,dim.height);return out;
 }finally{native.width=native.height=1;}
}
/** Where the print is, from the text boxes found on a small copy. Everything that could be a second document stays in. */
export function textRegion(boxes,w,h){
 if(!Array.isArray(boxes)||boxes.length<4)return null;
 const sizes=boxes.map(b=>Math.min(b.width,b.height)).sort((a,b)=>a-b),line=sizes[Math.floor(sizes.length/2)],near=line*3.5,group=boxes.map((_,i)=>i),find=i=>{while(group[i]!==i)i=group[i]=group[group[i]];return i};
 for(let i=0;i<boxes.length;i++)for(let j=0;j<i;j++){const a=boxes[i],b=boxes[j],dx=Math.max(0,Math.max(a.x,b.x)-Math.min(a.x+a.width,b.x+b.width)),dy=Math.max(0,Math.max(a.y,b.y)-Math.min(a.y+a.height,b.y+b.height));if(Math.min(dx,dy)<near&&Math.max(dx,dy)<near*4)group[find(i)]=find(j)}
 const areas=new Map();boxes.forEach((b,i)=>{const k=find(i),a=areas.get(k)||{n:0,left:w,top:h,right:0,bottom:0};a.n++;a.left=Math.min(a.left,b.x);a.top=Math.min(a.top,b.y);a.right=Math.max(a.right,b.x+b.width);a.bottom=Math.max(a.bottom,b.y+b.height);areas.set(k,a)});
 const keep=[...areas.values()].filter(a=>a.n>=4);if(!keep.length)return null;
 const pad=line*3,left=Math.max(0,Math.min(...keep.map(a=>a.left))-pad),top=Math.max(0,Math.min(...keep.map(a=>a.top))-pad),right=Math.min(w,Math.max(...keep.map(a=>a.right))+pad),bottom=Math.min(h,Math.max(...keep.map(a=>a.bottom))+pad);
 return {x:left/w,y:top/h,width:(right-left)/w,height:(bottom-top)/h,line:line/Math.max(w,h)};
}
/** Part of a photo, from its full resolution: about 36 px per printed line, 2000 to 3200 px on the long side, never enlarged. */
export async function photoPart(file,{crop=null,region=null,edge=0}={}){
 const decoded=await decodeImage(file);
 try{const image=decoded.image,w=image.width||image.naturalWidth,h=image.height||image.naturalHeight,c=cropBounds(w,h,crop),r=region||{x:0,y:0,width:1,height:1};
  const b={x:c.x+r.x*c.width,y:c.y+r.y*c.height,width:r.width*c.width,height:r.height*c.height},long=Math.max(b.width,b.height);
  const scale=Math.min(1,edge?edge/long:Math.max(2000/long,Math.min(3200/long,region?36/(region.line*Math.max(c.width,c.height)):0)),Math.sqrt(OCR_IMAGE_LIMIT/(b.width*b.height)));
  const out=newCanvas(Math.max(1,Math.round(b.width*scale)),Math.max(1,Math.round(b.height*scale))),ctx=out.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);ctx.imageSmoothingQuality='high';ctx.drawImage(image,b.x,b.y,b.width,b.height,0,0,out.width,out.height);return out;
 }finally{decoded.close()}
}
