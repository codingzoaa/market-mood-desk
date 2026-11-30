import {guardClock,guardSettings} from '../../src/account/loss-guard.mjs';
// Daily KST collection, including the 20:00 sample.
export function monitorWindow(now=Date.now()){const c=guardClock(now);return c.time>='08:00'&&c.time<='20:00';}
export function nextMonitorAt(now=Date.now()){const next=(Math.floor(now/60000)+1)*60000;if(monitorWindow(next))return next;const c=guardClock(now);let at=Date.parse(c.date+'T08:00:00+09:00');if(at<=now)at+=86400000;return at;}
export function pushDecision(snapshot,previous,raw,now=Date.now()){
 if(!snapshot||!Number.isFinite(Date.parse(snapshot.lastSampleAt))||Math.abs(now-Date.parse(snapshot.lastSampleAt))>90000||!Number.isFinite(snapshot.ratio)||snapshot.ratio<0)return {kind:null,notificationState:previous||null};
 const c=guardSettings(raw),s=previous?.date===snapshot.date?{...previous}:{date:snapshot.date,warned:false,limited:false,lastLimitAt:null};
 if(snapshot.ratio<c.warnPercent/200)Object.assign(s,{warned:false,limited:false,lastLimitAt:null});
 let kind=null;if(snapshot.ratio>=1){if(!s.limited||c.repeatMinutes>0&&now-(s.lastLimitAt||0)>=c.repeatMinutes*60000){kind='LIMIT';s.lastLimitAt=now;}Object.assign(s,{warned:true,limited:true});}else if(snapshot.ratio>=c.warnPercent/100&&!s.warned){kind='WARNING';s.warned=true;}
 return {kind,notificationState:s};
}
