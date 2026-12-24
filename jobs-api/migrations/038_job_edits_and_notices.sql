-- Additive only: existing jobs are not touched.
-- An employer's changes to a job that is live. The job stays up as it was until the changes are approved.
CREATE TABLE job_edits (
  job_id         INT UNSIGNED NOT NULL,
  form           TEXT         NOT NULL,                 -- the submitted form as JSON
  status         ENUM('pending','rejected') NOT NULL DEFAULT 'pending',
  reject_reason  VARCHAR(300) NULL,
  submitted_at   DATETIME     NOT NULL,                 -- UTC
  PRIMARY KEY (job_id),
  KEY idx_job_edits_status (status),
  CONSTRAINT fk_job_edits_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Reminder emails already sent, so a restart never sends one twice. "ref" is what it was about (e.g. the expiry date).
CREATE TABLE job_notices (
  job_id   INT UNSIGNED NOT NULL,
  kind     VARCHAR(20)  NOT NULL,
  ref      VARCHAR(40)  NOT NULL,
  sent_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (job_id, kind, ref),
  CONSTRAINT fk_job_notices_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
