-- Anonymous reports of uncaught JavaScript errors from the browser game.
-- One row per distinct break (fingerprint), not per report. No save ids, hero
-- names, Hero Codes, emails, IP addresses or player code are stored: the
-- client scrubs the report, the worker validates it against a strict field
-- allowlist, and rows are pruned 90 days after a break was last seen.

CREATE TABLE IF NOT EXISTS js_error_reports (
    fingerprint TEXT PRIMARY KEY,         -- hex SHA-256 of name, message and top frame
    name TEXT NOT NULL,                   -- error kind, e.g. ReferenceError
    message TEXT NOT NULL,                -- scrubbed message, at most 200 characters
    top_frame TEXT NOT NULL DEFAULT '',   -- e.g. world.js:812
    sample TEXT NOT NULL,                 -- the first validated payload, as JSON
    first_seen TEXT NOT NULL,             -- ISO-8601 UTC
    last_seen TEXT NOT NULL,              -- ISO-8601 UTC
    count INTEGER NOT NULL DEFAULT 0,     -- reports received
    filed_count INTEGER NOT NULL DEFAULT 0, -- count when the GitHub issue was last filed or updated
    github_issue_number INTEGER,          -- set once an issue is filed
    last_filed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_js_error_reports_issue
    ON js_error_reports(github_issue_number, count DESC);

CREATE INDEX IF NOT EXISTS idx_js_error_reports_last_seen
    ON js_error_reports(last_seen);
