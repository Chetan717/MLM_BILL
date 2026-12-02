-- Account-specific recovery email, never shared by mobile login accounts.
ALTER TABLE users ADD COLUMN recovery_email TEXT;
CREATE TABLE IF NOT EXISTS password_reset_otps (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS password_reset_otps_user ON password_reset_otps(user_id, created_at);
