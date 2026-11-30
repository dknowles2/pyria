-- Pyria D1 anonymous, aggregate-only Guest Mode trial & usage telemetry
-- Strictly no PII, no save IDs, no hero names, and no raw code blobs.

CREATE TABLE IF NOT EXISTS guest_trial_stats_daily (
    day TEXT NOT NULL,                  -- YYYY-MM-DD (UTC)
    trial_id TEXT NOT NULL,
    difficulty_mode TEXT NOT NULL,      -- explorer | standard | challenge
    attempts INTEGER NOT NULL DEFAULT 0,
    passes INTEGER NOT NULL DEFAULT 0,
    first_try_passes INTEGER NOT NULL DEFAULT 0,
    unique_attempters INTEGER NOT NULL DEFAULT 0,
    unique_solvers INTEGER NOT NULL DEFAULT 0,
    hinted_attempts INTEGER NOT NULL DEFAULT 0,
    total_hints INTEGER NOT NULL DEFAULT 0,
    tier3_hints INTEGER NOT NULL DEFAULT 0,
    tier0_hints INTEGER NOT NULL DEFAULT 0,
    tier1_hints INTEGER NOT NULL DEFAULT 0,
    tier2_hints INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, trial_id, difficulty_mode)
);

CREATE INDEX IF NOT EXISTS idx_guest_trial_stats_daily_trial
    ON guest_trial_stats_daily(trial_id, day DESC);

CREATE TABLE IF NOT EXISTS guest_trial_error_stats_daily (
    day TEXT NOT NULL,                  -- YYYY-MM-DD (UTC)
    trial_id TEXT NOT NULL,
    difficulty_mode TEXT NOT NULL,
    error_type TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, trial_id, difficulty_mode, error_type)
);

CREATE INDEX IF NOT EXISTS idx_guest_trial_error_stats_daily_trial
    ON guest_trial_error_stats_daily(trial_id, day DESC);

CREATE TABLE IF NOT EXISTS usage_stats_daily (
    day TEXT NOT NULL,                  -- YYYY-MM-DD (UTC)
    event_type TEXT NOT NULL,           -- allow-listed funnel event name
    dimension TEXT NOT NULL DEFAULT '', -- optional allow-listed dimension
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, event_type, dimension)
);

CREATE INDEX IF NOT EXISTS idx_usage_stats_daily_event
    ON usage_stats_daily(event_type, day DESC);
