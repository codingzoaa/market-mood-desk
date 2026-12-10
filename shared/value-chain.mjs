import { canonicalSector } from './sector-classification.mjs';
const safe = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
};
export function valueChainWarnings(document, registry) {
  const rows = new Map(registry.map((s) => [s.symbol, s])),
    warnings = [];
  for (const sector of document.sectors || [])
    for (const stage of sector.stages || [])
      for (const member of stage.members || []) {
        const stock = rows.get(member.symbol);
        if (!stock) warnings.push({ symbol: member.symbol, reason: 'registry 코드 없음' });
        else if (stock.name !== member.name)
          warnings.push({ symbol: member.symbol, reason: '회사명 불일치' });
        if (!safe(member.sourceUrl))
          warnings.push({ symbol: member.symbol, reason: '공식 출처 확인 필요' });
      }
  return warnings;
}
export function valueChainFor(document, sector, registry, quotes = new Map()) {
  const entry = (document.sectors || []).find(
    (e) => canonicalSector(e.sector) === canonicalSector(sector),
  );
  if (!entry) return null;
  const stocks = new Map(registry.map((s) => [s.symbol, s]));
  return {
    ...entry,
    stages: entry.stages.map((stage) => ({
      ...stage,
      members: stage.members
        .filter((m) => stocks.get(m.symbol)?.name === m.name)
        .map((m) => {
          const q = quotes.get(m.symbol),
            stock = stocks.get(m.symbol);
          return {
            ...m,
            sourceUrl: safe(m.sourceUrl) ? m.sourceUrl : null,
            reviewRequired: m.reviewRequired || !safe(m.sourceUrl),
            changePct: q?.name === stock.name && q?.market === stock.market ? q.changePct : null,
          };
        }),
    })),
  };
}
