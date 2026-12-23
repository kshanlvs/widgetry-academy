-- Who taught a batch, and from which session. Changing a mentor adds a row; nothing is overwritten,
-- so past sessions and their attendance stay with the mentor who taught them.
CREATE TABLE IF NOT EXISTS batch_mentor_history (
  id              INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  batch_id        INT UNSIGNED  NOT NULL,
  from_session_no TINYINT UNSIGNED NOT NULL DEFAULT 1,
  mentor_uid      VARCHAR(128)  NULL,
  mentor_name     VARCHAR(120)  NULL,
  mentor_email    VARCHAR(190)  NULL,
  created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_bmh_batch (batch_id, from_session_no),
  CONSTRAINT fk_bmh_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Every existing batch starts with its current mentor from session 1 (only batches without a row yet)
INSERT INTO batch_mentor_history (batch_id, from_session_no, mentor_uid, mentor_name, mentor_email)
SELECT b.id, 1, b.mentor_uid, b.mentor_name, b.mentor_email FROM batches b
WHERE NOT EXISTS (SELECT 1 FROM batch_mentor_history h WHERE h.batch_id = b.id);
