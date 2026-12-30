import {zipCRC32} from '../src/safe-invoice-zip.js';
// Single, uncompressed XML member for the synthetic Worker integration test.
export function storedInvoice(xml){
 const name=Buffer.from('invoice.xml'),local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
 local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);
 local.writeUInt32LE(zipCRC32(xml),14);
 local.writeUInt32LE(xml.length,18);local.writeUInt32LE(xml.length,22);local.writeUInt16LE(name.length,26);
 central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);local.copy(central,6,4,30);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);
 end.writeUInt32LE(central.length+name.length,12);end.writeUInt32LE(local.length+name.length+xml.length,16);
 return Buffer.concat([local,name,xml,central,name,end]);
}
