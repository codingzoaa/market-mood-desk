# 나무증권(NH) 체결·차트 → 마킨뷰 매매일지

2026-12-21. 마킨뷰(`codingzoaa.github.io/pulse`) 매매일지가 본인 나무증권 계좌의 실제 체결내역과 종목 차트를 불러옵니다.

## 경로

| 경로 | 내용 | NH PLUG API |
|---|---|---|
| `GET /api/namuh/status` | 앱키 등록 여부 | 없음 |
| `GET /api/namuh/fills?from=YYYY-MM-DD&to=YYYY-MM-DD` | 기간 안 거래일별 체결(주문 단위 평균가). 한 번에 거래일 31일까지, 최근 1년까지 | `/n2/acctinfo`, `/krstock/inquiry/v1/dailyOrderExecution` |
| `GET /api/namuh/chart?code=005930&tf=D\|W\|5m&end=YYYY-MM-DD` | 일봉·주봉·분봉(KRX 정규장) | `/krstock/quote/v1/period` |

## 보안

- 모든 경로는 개인 노트 소유 키(`Authorization: Bearer`, `pnote:owner` 해시와 비교)가 맞아야 응답합니다. 소유 키가 없으면 조회하지 않습니다.
- 앱키·시크릿은 Worker Secret `NHPLUG_APP_KEY`·`NHPLUG_APP_SECRET`에만 있습니다(GitHub Secrets → 배포 워크플로가 전달). 브라우저·로그·D1 평문에 남지 않습니다.
- 주문 경로는 허용 목록에 없어 호출할 수 없습니다. 조회 3개와 토큰 발급만 보냅니다.
- 접근 토큰(24시간)과 지난 날짜 체결 캐시는 앱 시크릿에서 파생한 키로 AES-GCM 암호화해 D1 `state`에 둡니다. 토큰 재발급은 계좌주에게 보안 알림이 가므로 만료·401일 때만 합니다.
- 계좌번호는 응답에서 끝 4자리만 남깁니다. 특정 계좌만 쓰려면 Secret `NHPLUG_ACCOUNT_NO`를 추가합니다(없으면 실계좌 전부).

## 전송

`api.nhplug.com:8443`은 LS 연동과 같은 방식(`cloudflare:sockets`, 인증서 검증 TLS)으로 보냅니다. 호출 간격은 260ms(초당 4회 이하)입니다.
