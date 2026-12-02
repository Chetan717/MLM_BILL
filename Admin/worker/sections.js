/** Compact D1 collection sharding. Keeps every individual D1 row well below 2 MB.
 * The existing front end receives the same object structure, with no full-row writes.
 */
const CHUNK=100;
export function explodeWorkspace(data){
 const result={};
 for(const [key,val] of Object.entries(data)){
  if(!/^[a-zA-Z][a-zA-Z0-9]*$/.test(key))throw new Error('Invalid workspace key');
  if(Array.isArray(val)){
   for(let i=0;i<Math.max(1,Math.ceil(val.length/CHUNK));i++)result[`${key}:${String(i).padStart(6,'0')}`]=JSON.stringify(val.slice(i*CHUNK,(i+1)*CHUNK));
  }else result[key]=JSON.stringify(val);
 }
 for(const [k,v] of Object.entries(result))if(v.length>1_700_000)throw new Error(`Record too large: ${k}; reduce oversized attachment`);
 return result;
}
export function assembleWorkspace(rows){
 const data={};
 for(const {section_key,data:raw} of [...rows].sort((a,b)=>a.section_key.localeCompare(b.section_key))){
  const at=section_key.indexOf(':');const key=at<0?section_key:section_key.slice(0,at),value=JSON.parse(raw);
  if(at>=0){if(!Array.isArray(value))throw new Error('Corrupted workspace collection');(data[key]??=[]).push(...value)}else data[key]=value;
 }
 return data;
}
export function changedSections(oldMap,newMap){
 const writes=[],removes=[];
 for(const [k,v] of Object.entries(newMap))if(oldMap[k]!==v)writes.push({key:k,data:v});
 for(const k of Object.keys(oldMap))if(!Object.hasOwn(newMap,k))removes.push(k);
 return {writes,removes};
}
