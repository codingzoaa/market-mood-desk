import {useEffect,useState} from 'react';
export const desktopQuery='(min-width: 1024px)';
export default function useWorkspaceLayout(){
 const read=()=>typeof window!=='undefined'&&(window.matchMedia?window.matchMedia(desktopQuery).matches:window.innerWidth>=1024)?'desktop' as const:'mobile' as const;
 const [layout,setLayout]=useState(read);
 useEffect(()=>{const media=window.matchMedia?.(desktopQuery),update=()=>setLayout(read());media?.addEventListener('change',update);window.addEventListener('resize',update);update();return()=>{media?.removeEventListener('change',update);window.removeEventListener('resize',update);};},[]);
 return layout;
}
