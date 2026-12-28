// Bounded preparation packet. No program-specific forms, submission or remote storage.
export const GRANT_PACK_MAX_FILES=20;
export const GRANT_PACK_MAX_BYTES=20*1024*1024;
export const GRANT_PACK_MAX_FILE_BYTES=10_000_000;
export const grantPackUUID=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
export const grantPackHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const extensions=Object.freeze({'application/pdf':'pdf','application/xml':'xml','text/xml':'xml','text/csv':'csv','application/zip':'zip','image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif','image/gif':'gif','image/tiff':'tiff'});
export function grantPackPath(id,mime){
 if(!grantPackUUID(id))throw Error('Identificator original nevalid.');
 return 'originale/'+id+'.'+(Object.hasOwn(extensions,mime)?extensions[mime]:'bin');
}
export function grantPackEtag(value){return typeof value==='string'&&value.length>0&&value.length<=256&&!/[^\x21-\x7e]/.test(value);}
export function grantPackSize(value){return Number.isSafeInteger(value)&&value>0&&value<=GRANT_PACK_MAX_FILE_BYTES;}
