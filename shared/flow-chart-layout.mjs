export function flowChartLayout(width=760){
 const scale=760/Math.max(200,Number.isFinite(width)&&width>0?width:760);
 const left=Math.max(64,64*scale),right=Math.max(64,48*scale);
 return {fontSize:Math.max(12,12*scale),left,right,plotWidth:760-left-right};
}
