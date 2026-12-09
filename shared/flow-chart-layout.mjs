export function flowChartLayout(width=760){
 const scale=760/Math.max(200,Number.isFinite(width)&&width>0?width:760);
 const left=Math.max(64,64*scale),right=Math.max(64,48*scale);
 return {fontSize:Math.max(12,12*scale),left,right,plotWidth:760-left-right};
}
export function flowChartTicks(ticks,open,end,width=760){
 if(ticks.length<2)return ticks;
 const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(2,4)),layout=flowChartLayout(width);
 const x=t=>(minute(t)-minute(open))/(minute(end)-minute(open))*layout.plotWidth*width/760;
 const selected=[ticks[0]],last=ticks.at(-1);
 for(const t of ticks.slice(1,-1))if(x(t)-x(selected.at(-1))>=48&&x(last)-x(t)>=48)selected.push(t);
 return [...selected,last];
}

// Clean amount ticks with a zero grid and bounded padding on asymmetric ranges.
export function amountAxisTicks(values){
 const finite=values.filter(Number.isFinite),lo=Math.min(0,...finite),hi=Math.max(0,...finite);
 if(lo===hi)return [-2,-1,0,1,2];
 const raw=(hi-lo)/5,power=10**Math.floor(Math.log10(raw));
 const step=[1,2,2.5,5,10].map(v=>v*power).find(v=>v>=raw)||power*10;
 const start=Math.floor(lo/step)*step,end=Math.ceil(hi/step)*step;
 return Array.from({length:Math.round((end-start)/step)+1},(_,i)=>Number((start+i*step).toPrecision(12)));
}
export function observedChartEnd(points,open,fallback){
 const times=points.map(p=>p.time?.slice(0,4)).filter(t=>/^\d{4}$/.test(t)&&t>open);
 return times.length?times.sort().at(-1):fallback;
}
