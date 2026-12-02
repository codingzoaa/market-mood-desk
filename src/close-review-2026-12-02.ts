import type {CloseReview} from './close-reviews';
// Verified same-day LS quote sample + dated news headlines; missing measurements are not inferred.
export const review20261202:CloseReview={
  "date": "2026-12-02",
  "session": "KRX 정규장 마감 · LS 저장 종목 검증",
  "summary": "거래대금 상위 LS 표본·당일 신뢰매체 기사로 교차확인한 강세 섹터 2개",
  "coverageNote": "정규장 종가 확인, LS 표본에서 동반 상승한 종목에 한해 당일 매체 기사와 교차검증. 상승 종목 2개 이상·상승 비율 60% 이상·표본 평균 양수 조건이며, 평균등락률·상승 비율·거래대금 순으로 선정합니다. KRX 공식 섹터 TOP5 순위가 아닙니다. 당일 시가총액·섹터 전체 Breadth·대표종목 기관/외국인 수급·확정 지속일 등 미확인 값은 강도점수 미산출. 기사 제목만으로 인과관계를 확정하지 않음. 검증 가능한 2개만 등록.",
  "marketFlow": "종목별 수급 원자료 미확인 · 섹터 수급 점수 미산출",
  "sources": [
    {
      "title": "한국경제 · 네이버 뉴스 · 2026-12-02 · 가온전선, 美 데이터센터 수주에 11% 급등…AI 인프라주 강세",
      "url": "https://www.hankyung.com/article/2026120236446"
    },
    {
      "title": "뉴스핌 · 네이버 뉴스 · 2026-12-02 · [특징주] 삼성전자 20만원 돌파…SK하이닉스 132만원대 회복",
      "url": "https://www.newspim.com/news/view/20261202000316"
    }
  ],
  "sectors": [
    {
      "name": "전력기기",
      "status": "NEW",
      "kind": "정규장 LS 표본 평균 +8.63% · 당일 매체 기사 · NEW 잠정",
      "leaderSymbol": "024840",
      "leader": "KBI메탈 +29.85%",
      "companions": "산일전기 +9.87% · 가온전선 +8.28% · LS ELECTRIC +7.29% · 효성중공업 +6.45%",
      "reason": "보도 요약: 인공지능(AI) 데이터센터 증설에 따른 전력 인프라 수요 확대 기대에 전선·전력기기주가 동반 강세를 보이고 있다",
      "outlook": "LS 거래대금 상위 표본에서 8/8개 종목 상승. 섹터 전체 종목 전수·기관/외국인 수급·신고가와 재료 지속성은 추가 확인이 필요합니다.",
      "change": "직전 거래일 동일 구성종목·거래대금 비교 미확인. NEW는 당일 편집 선정의 잠정 분류이며 신규 추세 확정을 뜻하지 않습니다.",
      "sourceIds": [
        0
      ]
    },
    {
      "name": "반도체",
      "status": "NEW",
      "kind": "정규장 LS 표본 평균 +1.60% · 당일 매체 기사 · NEW 잠정",
      "leaderSymbol": "399720",
      "leader": "가온칩스 +10.43%",
      "companions": "세미파이브 +9.23% · 미코 +6.85% · 삼성전기 +5.63% · HPSP +5.16%",
      "reason": "관련 보도: 삼성전자 20만원 돌파…SK하이닉스 132만원대 회복",
      "outlook": "LS 거래대금 상위 표본에서 27/35개 종목 상승. 섹터 전체 종목 전수·기관/외국인 수급·신고가와 재료 지속성은 추가 확인이 필요합니다.",
      "change": "직전 거래일 동일 구성종목·거래대금 비교 미확인. NEW는 당일 편집 선정의 잠정 분류이며 신규 추세 확정을 뜻하지 않습니다.",
      "sourceIds": [
        1
      ]
    }
  ]
};
