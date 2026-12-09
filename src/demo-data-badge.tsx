export default function DemoDataBadge({demo}:{demo:boolean}){
 if(!demo)return null;
 return <strong className="demo-data-badge" role="status" aria-label="가상 데이터 · 실제 시세가 아닙니다" title="예시 화면의 종목 가격·등락률·거래대금은 가상 값입니다">가상 데이터</strong>;
}
