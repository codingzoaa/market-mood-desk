import {useEffect,useState} from 'react';
export default function useSectorEntries(key:string,at:string,ids:string[]){
 const [result,setResult]=useState<{key:string;at:string;ids:Set<string>}>({key:'',at:'',ids:new Set()});
 const signature=JSON.stringify(ids);
 useEffect(()=>{if(!at||!ids.length){setResult({key,at,ids:new Set()});return;}try{const storageKey='marketnote:sector-entries:'+key;const old=JSON.parse(localStorage.getItem(storageKey)||'null');const current={at,ids};const record=old?.current?.at===at?old:{current,previous:old?.current||null};localStorage.setItem(storageKey,JSON.stringify(record));const baseline=record.previous?.ids;setResult({key,at,ids:new Set(Array.isArray(baseline)?ids.filter(id=>!baseline.includes(id)):[])});}catch{setResult({key,at,ids:new Set()});}},[key,at,signature]);
 return result.key===key&&result.at===at?result.ids:new Set<string>();
}
