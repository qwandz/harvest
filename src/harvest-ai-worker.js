// Dedicated local parser worker: raw content stays in the browser; timeout is enforced by caller.
import readXlsx from 'read-excel-file/universal-single-thread';
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';
import sqliteWasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
import {parseImporterFile} from './harvest-ai-files.js';
self.onmessage=async({data})=>{
 try{
  const ext=String(data.name).split('.').pop().toLowerCase();
  const SQL=['db','sqlite','sqlite3'].includes(ext)?await initSqlJs({locateFile:()=>sqliteWasm}):undefined;
  const tables=await parseImporterFile(new Uint8Array(data.bytes),String(data.name),data.encoding,{readXlsx,SQL});
  self.postMessage({tables});
 }catch(e){self.postMessage({error:typeof e?.message==='string'&&e.message.length<240?e.message:'Fișier invalid sau nesuportat.'})}
};
