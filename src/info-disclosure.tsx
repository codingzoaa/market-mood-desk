import type {ReactNode} from 'react';

/** Secondary information remains available through a keyboard-accessible disclosure. */
export default function InfoDisclosure({title='설명·계산 기준',children,panel=false,onToggle}:{title?:string;children:ReactNode;panel?:boolean;onToggle?:(open:boolean)=>void}){
 return <details onToggle={event=>onToggle?.(event.currentTarget.open)} className={'info-disclosure'+(panel?' info-disclosure-panel':'')}><summary>{title}</summary><div className="info-disclosure-body">{children}</div></details>;
}
