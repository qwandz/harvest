// Dedicated migration preview worker. No network requests or database engine.
import readXlsx from 'read-excel-file/universal-single-thread';
import {parseMigrationBatch} from './harvest-migration-parser.js';
self.onmessage=async({data})=>{
 try{const result=await parseMigrationBatch(data?.files,data?.encoding,{readXlsx});self.postMessage(result)}
 catch(e){self.postMessage({error:e instanceof Error&&e.message.length<=240?e.message:'Selecția nu poate fi citită. Exportă tabele simple, fără formule sau scripturi.'})}
};
