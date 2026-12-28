// D1 표 정의. migrations/0001_calendar_events.sql과 같은 내용이며(테스트가 일치를 확인), 첫 저장 때 없으면 만듭니다.
export const CALENDAR_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS calendar_events (event_id TEXT PRIMARY KEY, category TEXT NOT NULL, title TEXT NOT NULL, series TEXT, edition TEXT, phase TEXT NOT NULL, start_at_utc TEXT, end_at_utc TEXT, local_date TEXT NOT NULL, local_end_date TEXT, date_only INTEGER NOT NULL, timezone TEXT NOT NULL, from_day TEXT NOT NULL, to_day TEXT NOT NULL, country_code TEXT NOT NULL DEFAULT '', region TEXT NOT NULL, place TEXT, sectors_json TEXT NOT NULL DEFAULT '[]', aliases_json TEXT NOT NULL DEFAULT '[]', confidence TEXT NOT NULL, status TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, source_id TEXT NOT NULL, source_name TEXT NOT NULL, source_url TEXT NOT NULL, evidence_date TEXT, verified_at TEXT NOT NULL, changed_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS calendar_events_days ON calendar_events(from_day, to_day)`,
 `CREATE TABLE IF NOT EXISTS calendar_sources (source_id TEXT NOT NULL, source_key TEXT NOT NULL, event_id TEXT NOT NULL, source_url TEXT NOT NULL, content_hash TEXT NOT NULL, evidence_date TEXT, last_success_at TEXT NOT NULL, last_failure_at TEXT, changed_at TEXT NOT NULL, conflict TEXT, PRIMARY KEY(source_id, source_key))`,
 `CREATE INDEX IF NOT EXISTS calendar_sources_event ON calendar_sources(event_id)`,
 `CREATE TABLE IF NOT EXISTS calendar_revisions (event_id TEXT NOT NULL, version INTEGER NOT NULL, prev_date TEXT NOT NULL, prev_end_date TEXT, prev_start_at_utc TEXT, prev_status TEXT NOT NULL, new_date TEXT NOT NULL, new_end_date TEXT, new_start_at_utc TEXT, new_status TEXT NOT NULL, reason TEXT, source_name TEXT NOT NULL, source_url TEXT NOT NULL, confirmed_at TEXT NOT NULL, UNIQUE(event_id, version))`,
 `CREATE INDEX IF NOT EXISTS calendar_revisions_time ON calendar_revisions(confirmed_at)`,
 `CREATE TABLE IF NOT EXISTS calendar_alert_settings (owner TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, stages_json TEXT NOT NULL, categories_json TEXT NOT NULL, confidences_json TEXT NOT NULL, changes_enabled INTEGER NOT NULL DEFAULT 0, enabled_at TEXT, changes_enabled_at TEXT, updated_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS calendar_alert_logs (recipient TEXT NOT NULL, event_id TEXT NOT NULL, version INTEGER NOT NULL, stage TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 1, claimed_at TEXT NOT NULL, retry_at TEXT, sent_at TEXT, error TEXT, UNIQUE(recipient, event_id, version, stage))`,
 `CREATE INDEX IF NOT EXISTS calendar_alert_logs_event ON calendar_alert_logs(event_id, status)`,
];
const ready=new WeakSet();
/** 저장 경로에서만 부릅니다. 공개 조회는 표를 만들지 않습니다. */
export async function ensureCalendarTables(env){if(ready.has(env.DB))return;await env.DB.batch(CALENDAR_SCHEMA.map(sql=>env.DB.prepare(sql)));ready.add(env.DB);}
export const tableMissing=e=>/no such table/i.test(String(e?.message||e));
