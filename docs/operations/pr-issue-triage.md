# 열린 PR·이슈 정리

2026-12-09 KST 점검. 시작 시 열린 PR 12건·이슈 1건을 확인했습니다. 기능 PR은 오래됐다는 이유만으로 병합하거나 종료하지 않았습니다.

## 종료한 PR

아래 세 PR의 변경 파일은 `public/sector-review-status.json` 하나뿐입니다. main에는 2026-12-08 거래일의 이후 상태가 있어 과거 검증 상태로 되돌리는 변경은 종료했습니다. 코드·날짜별 리뷰 본문은 포함되지 않으며 브랜치와 이력은 보존했습니다.

| PR | 대상 날짜 | 처리 |
|---|---|---|
| [#104](https://github.com/codingzoaa/market-mood-desk/pull/104) | 2026-11-19 | 종료 |
| [#108](https://github.com/codingzoaa/market-mood-desk/pull/108) | 2026-11-24 | 종료 |
| [#115](https://github.com/codingzoaa/market-mood-desk/pull/115) | 2026-11-25 | 종료 |

## 보존한 PR 9건

| PR | 내용 | 남긴 이유·다음 판단 |
|---|---|---|
| [#75](https://github.com/codingzoaa/market-mood-desk/pull/75) | 11/09 리뷰 | 같은 날짜의 현재 기록이 존재하지만 당시 원문 근거와 내용 차이 대조 필요. E19 적용 후에는 TS 추가가 아닌 JSON 갱신 방식으로 재검토 |
| [#76](https://github.com/codingzoaa/market-mood-desk/pull/76) | 후보 피드 기반 자동 발행 | 현재 파이프라인과 다른 후보 피드·검증 절차. 중복 일정 및 미검증 병합 방지 조건을 비교해야 함 |
| [#137](https://github.com/codingzoaa/market-mood-desk/pull/137) | 정규화된 섹터 기록 | D1·발송·캘린더 경로를 함께 바꾸므로 기능·호환성 검토 필요 |
| [#141](https://github.com/codingzoaa/market-mood-desk/pull/141) | 섹터별 상승 재료 압축 | 발송 문구·출처 로직이 있어 일괄 폐기하지 않음. 기한 경과 재발송 워크플로는 다시 도입하지 않도록 선별 적용 필요 |
| [#52](https://github.com/codingzoaa/market-mood-desk/pull/52) | 동일 구성 테마 중복 제거 | 별도 랭킹 동작 변경이므로 현재 표본·대금 분배 의미 검토 필요 |
| [#53](https://github.com/codingzoaa/market-mood-desk/pull/53) | Leadership V2·분봉·RVOL | 선택 활성화 방식·DB 마이그레이션·LS 규격 검증이 남은 기능 개발안 |
| [#54](https://github.com/codingzoaa/market-mood-desk/pull/54) | Breadth 미등록일 보완 | 현재 수집과 자료 품질 비교가 필요한 초안 |
| [#55](https://github.com/codingzoaa/market-mood-desk/pull/55) | 정규장 근거 수집 파일럿 | 실제 규격·원자료 검증 전 자동 활성화하지 않음 |
| [#57](https://github.com/codingzoaa/market-mood-desk/pull/57) | 계좌 전용 Worker 초안 | 민감한 서비스 경계와 이전 레거시 기능이 포함돼 비공개 분리·인증 검토와 함께 판단 |

기능 PR의 코드를 이번 E 패치에 병합하지 않았습니다. PR 제목·본문·변경 파일 목록을 점검한 것이며 모든 기능 PR의 전체 코드를 심층 검토 완료했다는 뜻은 아닙니다.

## 원익홀딩스 이슈 #95

[#95](https://github.com/codingzoaa/market-mood-desk/issues/95)는 자동 저장 실패 댓글이 남아 있습니다. 요청은 로봇 분류이지만 현재 저장소 기본 검증 자료(`src/data/stock-map-verified.json`)는 반도체로 되어 있습니다. 운영 DB 공통 분류까지 확인한 결과는 아니므로 완료로 종료하지 않았습니다.

이 이슈의 제목·본문을 편집하면 `shared-sector-edit.yml`의 `issues: [opened, edited]`가 다시 실행될 수 있습니다. 운영 정리 목적으로 요청을 재제출하거나 분류를 바꾸지 않도록 본문은 수정하지 않았습니다. 분류 근거와 운영 공통 분류를 대조한 뒤 별도 판단이 필요합니다.
