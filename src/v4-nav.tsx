const links = [
  ['overview', '시장 홈'],
  ['briefing', '시장 브리핑'],
  ['sectors', '섹터·주도주'],
  ['explorer', '종목 탐색기'],
  ['radar', '뉴스 레이더'],
  ['watchlist', '관심종목'],
  ['events', '통합 일정'],
  ['signals', '시장 분석'],
  ['stocks/vwma', '트레이딩 도구'],
  ['lab', '전략 백테스트'],
  ['data-status', '데이터 상태'],
];
export function QuickNav({ path }: { path: string }) {
  return (
    <nav className="mn4-quick" aria-label="통합 바로가기">
      <strong>
        MARKETNOTE <b>4.0</b>
      </strong>
      {links.map(([to, label]) => (
        <a key={to} href={'#' + to} aria-current={to === path ? 'location' : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
