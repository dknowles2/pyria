-- Track one-time welcome email delivery when a parent first links a child's hero
ALTER TABLE parent_preferences ADD COLUMN welcome_email_sent_at TEXT;
