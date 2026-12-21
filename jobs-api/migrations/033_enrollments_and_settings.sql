-- One row per paid student per batch course. Filled from payments by the admin "sync" (idempotent).
-- batch_id is the batch the student is assigned to for this course (NULL = paid, not assigned yet).
CREATE TABLE IF NOT EXISTS course_enrollments (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  uid          VARCHAR(128)  NOT NULL,
  course       VARCHAR(40)   NOT NULL,              -- batch course key: flutter-10-days, bloc-crash-course, flutter-clean-architecture
  name         VARCHAR(120)  NULL,
  email        VARCHAR(190)  NULL,
  phone        VARCHAR(20)   NULL,
  status       ENUM('paid','part-paid','refunded') NOT NULL DEFAULT 'paid',
  amount_paid  INT UNSIGNED  NULL,                  -- rupees
  source       VARCHAR(20)   NOT NULL DEFAULT 'sync',
  batch_id     INT           NULL,
  synced_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ce_uid_course (uid, course),
  KEY ix_ce_batch (batch_id),
  KEY ix_ce_course (course, status),
  CONSTRAINT fk_ce_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE SET NULL
);

-- Admin-set limits, so they can change as mentor availability changes.
CREATE TABLE IF NOT EXISTS batch_settings (
  k  VARCHAR(40)  NOT NULL,
  v  VARCHAR(200) NOT NULL,
  PRIMARY KEY (k)
);
INSERT IGNORE INTO batch_settings (k, v) VALUES ('batch_capacity', '10'), ('batches_per_day', '2');
