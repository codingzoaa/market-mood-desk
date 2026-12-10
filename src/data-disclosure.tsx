import {dataDeliveryNotice,sourcesForView} from '../shared/data-sources.mjs';
import {fmtMarketTime} from '../shared/market-time.mjs';

type Props={view:string;demo?:boolean;failed?:boolean;asOf?:string};
export default function DataDisclosure({view,demo=false,failed=false,asOf}:Props){
 return <footer className="v2-footer data-disclosure" aria-label="데이터 출처 및 이용 안내">
  <div className="data-disclosure-sources"><strong>연동 출처</strong><a className="data-status-link" href="#data-status" aria-current={view==='data-status'?'page':undefined}>데이터 상태</a><nav aria-label="데이터 원문 출처">{sourcesForView(view).map(source=><a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>)}</nav></div>
  <p><span>{dataDeliveryNotice({demo,failed,asOf})}</span>{asOf&&<time dateTime={asOf}> · 공통 시세 기준 {fmtMarketTime(asOf)}</time>} · 개별 값의 출처·기준 시각은 해당 카드에서 확인</p>
  <p>투자 판단을 위한 참고 정보이며 투자 권유가 아닙니다. 자료의 권리는 각 제공처에 있습니다.</p>
 </footer>;
}
