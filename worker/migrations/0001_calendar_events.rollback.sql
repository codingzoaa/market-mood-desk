-- 되돌리기: 먼저 CALENDAR_ALERTS_PAUSED를 "1"로 두고 Collect calendar events 작업을 끈 뒤 Worker를 이전 버전으로 돌립니다.
-- 표를 남겨 두어도 이전 Worker는 읽지 않으므로 지우지 않는 것이 기본입니다(변경 이력 보존).
-- 아래 두 표는 알림 설정과 발송 기록뿐이라 알림까지 완전히 걷어낼 때만 지웁니다. 일정·출처·변경 이력 표는 지우지 않습니다.
DROP TABLE IF EXISTS calendar_alert_settings;
DROP TABLE IF EXISTS calendar_alert_logs;
