import {useEffect,useRef,useState} from 'react';
import {flowChartLayout} from '../shared/flow-chart-layout.mjs';
export default function useFlowChartLayout(){
 const ref=useRef<SVGSVGElement>(null),[width,setWidth]=useState(760);
 useEffect(()=>{const node=ref.current;if(!node)return;const measure=()=>{const next=node.getBoundingClientRect().width;if(next>0)setWidth(next);};measure();const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;observer?.observe(node);window.addEventListener('resize',measure);return()=>{observer?.disconnect();window.removeEventListener('resize',measure);};});
 return {ref,width,...flowChartLayout(width)};
}
