// For replaceable reads only. Never abort a mutation on a change of view.
export function currentRead(){
 let current=null;
 function cancel(){
  const prior=current;current=null;prior?.abort();
 }
 async function run(fetchData,accept,live=()=>true){
  cancel();
  const request=current=new AbortController();
  try{
   const value=await fetchData(request.signal);
   if(request!==current||!live())return false;
   accept(value);return true;
  }catch(e){if(request!==current||!live())return false;throw e}
  finally{if(current===request)current=null}
 }
 return {run,cancel};
}
