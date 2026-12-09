# Automatic classification verification

The hourly `stock-classification.yml` job checks missing classifications on trading weekdays at 09:10–23:10 KST. GitHub scheduled runs may be delayed. The first code publication and manual dispatch also run verification.

Source: the exchange's public KIND listed-company download, https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13 . The job decodes its EUC-KR/CP949 bytes strictly, validates required columns, duplicate codes and coverage (at least 2,000 listed issuers, including at least 500 KOSPI and 1,000 KOSDAQ issuers), and records the source SHA256 and actual retrieval time. The retrieval time is not represented as the source's publication date.

The candidate queue combines collected ordinary stocks with previously pending entries. A verified result requires exact code, market and normalized legal-company-name agreement. Normalization removes whitespace and corporate prefixes; it does not fuzzy-match names or infer a preferred-share issuer from a similar code. Code-and-market-scoped aliases handle five confirmed quote abbreviations. Only the explicitly evidenced Samsung preferred-share mapping can connect 005935 to 005930; its issuer IR link is stored, and both parent name and market must agree. ETF/ETN, leverage/inverse and SPAC records are excluded.

The original 145 entries in `src/data/stock-map.json` are the naming baseline and remain unchanged. `worker/stock-taxonomy.mjs` translates official business/products into three separate fields: broad sector, one scoring subsector and business-exposure investment themes. Examples: a semiconductor deposition machine maps to 반도체 / 반도체 장비 / 증착·전공정, and a semiconductor test socket maps to 반도체 / 후공정·테스트 / 테스트·테스트소켓. Names already used by the catalog are reused. Industries absent from that initial universe (food, telecom, utilities, etc.) extend the taxonomy explicitly rather than being forced into unrelated sectors. Raw exchange industry names are kept in provenance, never used as a fallback taxonomy or copied into themes.

Specific product rules take priority over broad industry rules. Reviewed complex portfolios have exact issuer-name, symbol and industry guards plus an additional primary business-source URL and its separate review date. The official industry is not misrepresented as this site's investment taxonomy. Themes describe evidenced business exposure, not today's price catalyst, customer relationship or forecast. An unclear result remains pending; it never receives a speculative theme just from its company name. As of the initial taxonomy migration, 111 of the 112 added candidates have complete three-field classifications; 아리바이오홀딩스 remains pending because its legacy lighting description requires further current-business verification. Pending entries are reconsidered each scheduled run.

The generated `src/data/stock-map-verified.json` is separate from the curated map. Curated classifications always win. All automatic entries have `breadth:false`; this job never expands the Breadth universe. Quote prices, turnover, changes and observation timestamps are not written by this job.

The Worker merges the generated manifest with its discovery queue and exposes it through the read-only `/api/stock-map` endpoint. The main quote API and the sector-map page use that same result. Official verification applies to current quotes; populated historical LS tags are preserved. Pending official verification does not turn into an automatic sector signal.

Source failures or parser/identity/coverage errors leave the existing manifest and service intact. Tests run before a changed manifest is committed. Deployment is explicit because GITHUB_TOKEN commits do not trigger the normal push workflow. A later run checks the live manifest receipt and retries an incomplete deployment even if data has not changed. Same-day unchanged classifications do not create another data commit. Worker deployment shares the existing deployment concurrency group.

The older LS discovery stage now retries pending records instead of treating their existence as success. It upserts by symbol, flags ambiguous classifications, and uses a 24-hour LS-call cooldown. This cooldown does not prevent the hourly exchange-source verification. Only dynamic discovery/cooldown rows are written back to D1; the generated manifest is not duplicated into that state row.

Checks: `node --test tests/stock-verification.test.mjs`, `npm test`, `npx tsc --noEmit`, `npm run build`. Workflow reports retain verification counts and pending-reason counts for seven days, without credentials.

Taxonomy changes trigger the existing verification workflow. Its generated data is recomputed through the same rules on subsequent hourly runs, so automation does not revert to raw industry labels. The UI exposes official-industry provenance and separate corporate business evidence where applicable.

The daily retry includes product-evidenced music, dramas/VFX, cosmetics, games, robotics, optical networking and semiconductor equipment. Successful verification deploys the shared Worker registry and dispatches Pages so all views use the same classifications. Manual and shared edits keep precedence. Stale products and identity mismatches remain pending.


## 2026-12-09 기타 종목 LS 참고 분류

매시간 정각·30분 슬롯마다 기타(미분류 포함) 대상만 검사합니다. 대상이 없으면 KIND·LS 요청을 하지 않습니다. 회사명·종목코드·시장을 KIND로 대조한 후 LS t1532 종목별 테마를 우선 참고합니다. LS 테마가 없으면 검증된 사업 분류를 보완 근거로 사용하고 근거 부족 종목은 기타로 유지합니다. 정상 분류된 종목과 수동 확정 분류는 덮어쓰지 않습니다. LS 호출 제한과 18초 예산에 맞춰 회당 최대 10종목을 오래 대기한 순서로 처리하며 남은 기타는 다음 슬롯에 이어서 검사합니다. 시세 수집은 5분 간격을 유지합니다.
