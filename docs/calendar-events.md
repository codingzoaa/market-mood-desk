# 통합 일정 6개 기능: 변경·검증·배포·복구

기준 시각 2026-12-28(KST). 운영 DB 변경, push, 배포, 실제 텔레그램 발송은 하지 않았습니다.

## 바뀐 파일
**pulse**: `index.html` 한 개(통합 일정 화면만).

**market-mood-desk 새 파일**
- 저장·이력: `shared/calendar-model.mjs`, `worker/calendar-events.mjs`, `worker/calendar-schema.mjs`, `worker/migrations/0001_calendar_events.sql`, `0001_calendar_events.rollback.sql`
- 알림: `worker/calendar-alerts.mjs`
- 수집: `scripts/calendar-sources.mjs`, `scripts/collect-calendar-events.mjs`, `src/data/calendar-sources.json`, `.github/workflows/collect-calendar-events.yml`
- 테스트: `tests/calendar-events.test.mjs`, `tests/calendar-alerts.test.mjs`, `tests/calendar-sources.test.mjs`, `tests/helpers/calendar.mjs`

**market-mood-desk 고친 기존 파일**: `worker/index.mjs`, `worker/market-briefing.mjs`, `worker/wrangler.jsonc`, `shared/event-calendar.mjs`, `scripts/refresh-market-briefing.mjs`, `.github/workflows/deploy-ls-worker.yml`

## 실제로 수집한 일정 15건 (12월 28일, 저장 없이 시험 수집)
| 출처 | 건수 | 원문에서 읽은 날짜 근거 |
|---|---|---|
| CES 공식 | 7 | 일정표 EXHIBITS 칸이 열리는 1/6~1/9, 기조연설 6건은 현지 시각을 한국 시각으로 환산(Waymo 1/5 18:30 라스베이거스 = 1/6 11:30 KST) |
| MWC 공식 | 1 | "1 - 4 March 2027", 바르셀로나 |
| NVIDIA GTC 공식 | 3 | GTC 2027 3/15~3/18, 기조연설 3/15, 상파울루 서밋 1/28 |
| 미국 연방관보 API | 2 | 문서 2026-22735 시행일 2027-01-05, 2026-25903 시행일 2027-06-01 |
| 산업통상부 보도자료 | 2 | 172585 "12월 25일(금) 00시부터 적용", 172563 "시행(‘27.9.16.)" |

## 연결하지 못한 출처
| 출처 | 이유 | 필요한 것 |
|---|---|---|
| ASCO | 자동 접속을 403으로 거절. 우회하지 않음 | 공식 제공 경로 |
| 정책브리핑(korea.kr) | 이 작업 환경에서 접속 시간 초과. 분석 코드는 있으나 실물 검증을 못 해 꺼 둠 | 접속되는 환경에서 재확인 |
| 산업통상부 주간 보도계획 | 확인한 페이지에서 찾지 못함 | 게시 위치 |
| 재정경제부 API(data.go.kr 15162042) | 활용신청·응답 형식 확인 전 | `DATA_GO_KR_SERVICE_KEY`의 해당 API 활용신청 |
| 국회 | 인증키 없음 | `ASSEMBLY_API_KEY` |
| 국가법령정보 | 인증키 없음 | `LAW_API_KEY` |
| 정상회담, USTR, EU | 날짜가 정해진 형식으로 제공되지 않음 | 없음(제목 추측으로 넣지 않음) |
| 중국 상무부 | 접속 안 됨 | 접속 경로 |
| 일본 경제산업성 | 403으로 거절 | 공식 제공 경로 |

키는 GitHub Secrets에만 넣습니다. 이번 1차 배포에는 새 키가 필요 없습니다. 재정경제부·국회·법령 출처는 키를 넣는 것만으로 동작하지 않고, 연결 코드를 추가로 만들어야 합니다.

## 검증 결과
- `npm test`: 837개 통과, 실패 0개(작업 전 800개에 새 테스트 37개 추가). 타입 검사, 빌드, 비밀값 검사도 통과했습니다.
- 화면: 1440px와 390px에서 달력, 목록, 검색, 지역·종류·신뢰도 필터, 변경 이력, 알림 설정 저장, 서버 장애 시 기존 일정 유지, 가로 넘침 없음을 확인했습니다. 변경 이력·정상회담·추정 일정은 임시 자료로 확인했습니다.
- 알림: 가짜 발송기로만 확인했습니다. 기존 장후 브리핑 발송 시각은 그대로입니다.
- 실행하지 않은 것: 운영 DB 저장, GitHub Actions에서의 수집, 실제 텔레그램 발송, 실제 휴대폰 기기 확인, 뉴스 제목 일정(시험 당시 해당 기사 0건).

## 배포 순서
주의: market-mood-desk의 main에 합치면 Worker가 자동 배포되고, 매시 23분 수집도 켜집니다. 아래 1번을 먼저 하세요.
1. DB에 표 추가: `npx wrangler d1 execute market-note-ls --remote --file worker/migrations/0001_calendar_events.sql --config worker/wrangler.jsonc` (기존 표는 건드리지 않습니다)
2. market-mood-desk를 main에 합치고 Worker 배포 성공을 확인합니다.
3. Actions에서 `Collect calendar events`를 force로 한 번 실행하고 `/api/calendar-events?month=2027-01`에 CES가 나오는지 봅니다.
4. pulse를 main에 합쳐 화면을 올립니다.
5. 통합 일정의 '텔레그램 사전 알림 설정'에서 직접 켭니다. 켜기 전에는 한 건도 보내지 않습니다.

## 문제가 생기면
1. `worker/wrangler.jsonc`의 `CALENDAR_ALERTS_PAUSED`를 `"1"`로 바꿔 배포하고, Actions에서 `Collect calendar events`를 끕니다.
2. pulse를 이전 커밋으로 되돌립니다.
3. market-mood-desk를 이전 커밋으로 되돌려 Worker를 재배포합니다.
4. 필요할 때만 rollback SQL을 실행합니다. 알림 설정·기록만 지우고 일정과 변경 이력은 남깁니다.
