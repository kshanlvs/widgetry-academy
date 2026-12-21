-- Completion checklist per student (practice tasks and demo day, marked by the admin or mentor).
ALTER TABLE batch_members ADD COLUMN practice_done TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE batch_members ADD COLUMN demo_done TINYINT(1) NOT NULL DEFAULT 0;

-- Certificates issued to students. The id is random and printed on the PDF; the verify page looks it up here.
CREATE TABLE IF NOT EXISTS certificates (
  id          VARCHAR(16)   NOT NULL,              -- e.g. WA-7KQ2-M9X4
  batch_id    INT UNSIGNED  NOT NULL,
  member_id   INT UNSIGNED  NOT NULL,
  name        VARCHAR(120)  NOT NULL,
  course      VARCHAR(40)   NOT NULL,
  batch_title VARCHAR(140)  NOT NULL,
  start_date  DATE          NOT NULL,
  end_date    DATE          NOT NULL,
  issued_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status      ENUM('valid','revoked') NOT NULL DEFAULT 'valid',
  signature   VARCHAR(64)   NOT NULL,              -- HMAC of the fields above, checked on verify
  PRIMARY KEY (id),
  UNIQUE KEY uq_cert_member (member_id),
  KEY ix_cert_batch (batch_id),
  CONSTRAINT fk_cert_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE CASCADE,
  CONSTRAINT fk_cert_member FOREIGN KEY (member_id) REFERENCES batch_members (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
