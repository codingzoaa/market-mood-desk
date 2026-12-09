export function individualSignalDescription(netBuy) {
  if (!Number.isFinite(netBuy) || netBuy === 0) return '개인 수급 역지표 판단 보류 · 투자 권유 아님';
  return netBuy < 0
    ? '개인 순매도 우위는 주가에 우호적인 역지표 신호로 해석 · 투자 권유 아님'
    : '개인 순매수 우위는 주가에 부담이 되는 역지표 신호로 해석 · 투자 권유 아님';
}
