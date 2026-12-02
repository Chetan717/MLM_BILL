-- Allow Indian mobile + password logins while preserving existing users and sessions.
-- SQLite allows many NULL values in a UNIQUE index; existing accounts are NOT modified.
ALTER TABLE users ADD COLUMN mobile TEXT CHECK (mobile IS NULL OR (length(mobile)=10 AND mobile NOT GLOB '*[^0-9]*' AND substr(mobile,1,1) IN ('6','7','8','9')));
CREATE UNIQUE INDEX IF NOT EXISTS users_mobile_unique ON users(mobile) WHERE mobile IS NOT NULL;
