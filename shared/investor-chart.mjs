export const investorColors={individual:'#d97706',foreign:'#0d9488',institution:'#8b5cf6',index:'#475569'};
export function niceFiveTicks(values,{includeZero=false,minStep=1}={}){
 const finite=values.filter(Number.isFinite);let lo=finite.length?Math.min(...finite):0,hi=finite.length?Math.max(...finite):0;
 if(includeZero){lo=Math.min(0,lo);hi=Math.max(0,hi);}
 if(lo===hi){const pad=Math.max(minStep*2,Math.abs(lo)*.02);lo-=pad;hi+=pad;}
 const raw=Math.max(minStep,(hi-lo)/4),power=10**Math.floor(Math.log10(raw));
 for(let exponent=0;exponent<10;exponent++)for(const multiple of [1,2,2.5,4,5,10]){
  const step=Math.max(minStep,multiple*power*10**exponent);if(step<raw)continue;
  const start=Math.floor(lo/step)*step;if(start+4*step>=hi-1e-8)return Array.from({length:5},(_,i)=>Number((start+i*step).toPrecision(12)));
 }
 throw Error('AXIS_RANGE');
}
export function fiveDayTicks(length){return Array.from({length:Math.ceil(length/5)},(_,i)=>i*5);}
