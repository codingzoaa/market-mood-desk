import { buildDayNarrative, NARRATIVE_RULES } from '../shared/day-narrative.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import type { MarketDetails } from './market-details';
import DataState from './data-state';
export default function DayNarrative({
  date,
  observations,
  details,
}: {
  date: string;
  observations: any[];
  details?: MarketDetails;
}) {
  const rows = buildDayNarrative(
    date,
    observations,
    details?.date === date ? details.flowHistory : [],
  );
  return (
    <section className="day-narrative" aria-label="오늘의 흐름">
      <h3>오늘의 흐름 · 시간순 관측 요약</h3>
      <ol>
        {rows.map((row) => (
          <li key={row.label}>
            <strong>{row.label}</strong>
            {row.kind === 'empty' ? (
              <DataState kind="empty" compact>
                이 구간의 저장 관측 자료가 없습니다.
              </DataState>
            ) : (
              <>
                <small>
                  {fmtMarketTime(row.from)} → {fmtMarketTime(row.to)} · 종목 관측 {row.count}회 ·
                  KRX 수급 {row.flowCount}회{row.gap ? ' · 관측 사이 공백 있음' : ''}
                </small>
                {row.lines.length ? (
                  <ul>
                    {row.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p>관측이 부족해 구간 변화를 계산하지 않습니다.</p>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
      <details>
        <summary>서술 기준 · 참고용 · 투자 권유 아님</summary>
        <p>
          보관된 5분 관측의 처음·마지막 값을 비교합니다. 거래대금 증가는{' '}
          {NARRATIVE_RULES.turnoverSurgeEok}억 이상일 때만 표시합니다. 수급 전환은{' '}
          {NARRATIVE_RULES.maxGapMinutes}분 이내의 인접 관측에서 부호가 바뀐 경우이며 KRX 현물
          합계입니다. 정확한 전환 체결 시각이나 KRX+NXT 합계가 아닙니다. 최대{' '}
          {NARRATIVE_RULES.maxLines}문장/구간. 보관 시작 전·수집이 없는 시간외/NXT 구간은 복원하지
          않습니다.
        </p>
      </details>
    </section>
  );
}
