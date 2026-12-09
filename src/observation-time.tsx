import {createContext,useContext} from 'react';
import {fmtMarketTime,sameObservationMinute} from '../shared/market-time.mjs';
export const ObservationContext=createContext<string|undefined>(undefined);
export const observationLabel=fmtMarketTime;
export function chartObservation(date?:string,time?:string){if(!date||!time||!/^\d{4}(\d{2})?$/.test(time))return undefined;return date+'T'+time.slice(0,2)+':'+time.slice(2,4)+':'+(time.slice(4,6)||'00')+'+09:00';}
export default function ObservationTime({at,label='기준'}:{at?:string;label?:string}){const common=useContext(ObservationContext);if(sameObservationMinute(common,at))return null;return <time className="card-observation-time" dateTime={at} title={at||'수집된 기준 시각 없음'}>{label} {observationLabel(at)}</time>;}
