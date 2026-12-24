-- Additive only. Work emails employers have proved they can open, per account. The code itself is never stored, only its hash.
CREATE TABLE email_verifications (
  uid          VARCHAR(128) NOT NULL,
  email        VARCHAR(200) NOT NULL,
  code_hash    CHAR(64)     NULL,
  expires_at   DATETIME     NULL,                      -- UTC
  attempts     INT UNSIGNED NOT NULL DEFAULT 0,
  sent_at      DATETIME     NULL,                      -- UTC
  verified_at  DATETIME     NULL,                      -- UTC
  PRIMARY KEY (uid, email),
  KEY idx_email_verifications_email (email, sent_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
