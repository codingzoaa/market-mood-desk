import type {ReactNode} from 'react';

/** Secondary information remains available through a keyboard-accessible disclosure. */
export default function InfoDisclosure({title='설명·계산 기준',children,panel=false}:{title?:string;children:ReactNode;panel?:boolean}){
 return <details className={'info-disclosure'+(panel?' info-disclosure-panel':'')}><summary>{title}</summary><div className="info-disclosure-body">{children}</div></details>;
}
