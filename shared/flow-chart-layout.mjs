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
