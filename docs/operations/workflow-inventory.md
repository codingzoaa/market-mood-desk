# 워크플로·일회성 파일 정리

2026-12-09 KST 점검. 사용 중인 수집·발송·배포 워크플로의 트리거와 주기는 변경하지 않았습니다.

## 제거

- `sector-return-revision-20261202.yml`: 2026-12-02만 실행 가능한 재발송 작업으로 기한 경과. 기존 코드는 Git 이력에 보존됩니다.
- `docs/sector-calendar-pipeline-smoke-20261109.md`: 11월 9일 검증 완료를 알리는 두 줄짜리 기록이며 다른 파일에서 참조하지 않습니다. 검증 절차는 현재 워크플로와 테스트에 유지됩니다.

## 유지한 요청 JSON

| 요청 파일 | 참조하는 작업 | 유지 이유 |
|---|---|---|
| `.github/session-recovery-request.json` | `scripts/recover-delayed-session.mjs` | 지연 거래일 복구 입력 |
| `.github/sector-recovery-request.json` | `scripts/recover-sector-delivery.mjs` | 명시적으로 요청한 섹터 재발송 입력 |
| `.github/vwma-example-request.json` | `scripts/send-vwma-example.mjs`, `scripts/send-vwma-stored.mjs` | 요청한 예시·저장 보고서 입력 |
| `.github/vwma-delivery-request.json` | `scripts/relay-vwma-digest.mjs` | 발송 상태 확인 및 복구 입력 |

파일을 이동하면 push 경로 트리거가 다시 실행되거나 복구 입력이 없어질 수 있어 이번 정리에서는 변경하지 않았습니다. 수동 진단 워크플로도 사용하지 않는다고 입증되지 않아 보존합니다.

## 남은 워크플로 목록

| 파일 | 작업명 | 트리거 |
|---|---|---|
| `breadth-refresh.yml` | Refresh verified KOSPI breadth | push, workflow_dispatch, schedule |
| `build-ls-lossguard-windows.yml` | Build LS Loss Guard for Windows | push, workflow_dispatch |
| `check-pension-recovery.yml` | Diagnose pension recovery | push, workflow_dispatch |
| `deploy-ls-worker.yml` | Deploy LS Cloudflare Worker | push, workflow_dispatch, workflow_run |
| `deploy-private-account.yml` | Deploy private account loss guard | push, workflow_dispatch |
| `inspect-private-account.yml` | Inspect private account integration | push, workflow_dispatch |
| `investing-feed-probe.yml` | Verify public Investing quote access | workflow_dispatch |
| `kospi-pension-daily.yml` | Update KOSPI pension signal data | push, schedule, workflow_dispatch |
| `ls-classification-refresh.yml` | Refresh pending classifications from LS themes | workflow_dispatch, push |
| `market-briefing-refresh.yml` | Refresh market briefing news and events | schedule, workflow_dispatch, push, workflow_run |
| `market-indicator-refresh.yml` | Refresh global market indicators | schedule, push, workflow_dispatch |
| `naver-heatmap.yml` | Refresh Naver industry heatmap | workflow_dispatch, push, schedule |
| `operations-status.yml` | Refresh operations status | schedule, workflow_dispatch, push, workflow_run |
| `pages.yml` | Build and deploy dashboard | push, pull_request, workflow_dispatch, workflow_run |
| `sector-calendar-publish.yml` | Publish verified sector calendar at 17 KST | schedule, workflow_dispatch, workflow_run, push |
| `sector-news-relay.yml` | Relay Naver sector news to Cloudflare | schedule, push, workflow_dispatch, workflow_run |
| `session-recovery.yml` | Recover delayed KRX session data | workflow_run, workflow_dispatch |
| `shared-sector-edit.yml` | Save shared stock classification | issues, issues |
| `stock-classification.yml` | Verify missing stock classifications | workflow_dispatch, push, schedule |
| `stock-highlights-refresh.yml` | Refresh verified stock highs | schedule, push, workflow_dispatch |
| `telegram-market-close.yml` | Telegram Dual Briefings (16:10 KST, 30-minute retries) | workflow_dispatch |
| `telegram-sector-recovery.yml` | Recover owner-requested failed sector briefing | push, workflow_run |
| `telegram-vwma-digest.yml` | Deliver closing VWMA Telegram report | schedule, push, workflow_dispatch |
| `telegram-vwma-example.yml` | Send requested VWMA report once | push |
| `verify-naver-news.yml` | Verify Naver news connection | workflow_dispatch, push |
| `verify-vwma-capacity.yml` | Verify VWMA shared-key capacity | push, workflow_dispatch |
| `vwma-chart-diagnostic.yml` | Inspect stored VWMA chart inputs | push, workflow_dispatch |
| `vwma-evening-verify.yml` | Verify evening VWMA monitoring read-only | push, workflow_dispatch |
| `vwma-market-probe.yml` | Verify integrated VWMA chart API | push, workflow_dispatch |

남은 워크플로: 29개. 이름·최종 변경 시각만으로 비활성 또는 중복이라고 판정하지 않았습니다.
