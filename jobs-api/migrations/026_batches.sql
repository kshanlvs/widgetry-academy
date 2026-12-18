-- Batch tracking: a batch of students taught by one mentor, its 10 sessions,
-- the students in it, and attendance for each session.
-- Teaching mentors are kept apart from the mock-interview mentors (routes/mentors.ts).

CREATE TABLE IF NOT EXISTS teaching_mentors (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  uid         VARCHAR(128)  NULL,                   -- linked on the mentor's first sign-in with this verified email
  email       VARCHAR(190)  NOT NULL,               -- lower case
  name        VARCHAR(120)  NOT NULL,
  phone       VARCHAR(20)   NULL,
  active      TINYINT(1)    NOT NULL DEFAULT 1,
  created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tm_email (email),
  UNIQUE KEY uq_tm_uid (uid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS batches (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  title          VARCHAR(140)  NOT NULL,
  course         VARCHAR(40)   NOT NULL,
  start_date     DATE          NOT NULL,            -- calendar date (India) of the first session
  start_time     CHAR(5)       NOT NULL,            -- "HH:MM" India time
  days           VARCHAR(40)   NOT NULL,            -- comma list, e.g. "sat,sun"
  duration_min   INT UNSIGNED  NOT NULL DEFAULT 120,
  total_sessions TINYINT UNSIGNED NOT NULL DEFAULT 10,
  mentor_id      INT UNSIGNED  NULL,
  status         ENUM('active','cancelled') NOT NULL DEFAULT 'active',
  created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_batches_mentor (mentor_id),
  CONSTRAINT fk_batches_mentor FOREIGN KEY (mentor_id) REFERENCES teaching_mentors (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS batch_sessions (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  batch_id    INT UNSIGNED  NOT NULL,
  session_no  TINYINT UNSIGNED NOT NULL,
  starts_at   DATETIME      NOT NULL,              -- UTC
  status      ENUM('scheduled','held','cancelled') NOT NULL DEFAULT 'scheduled',
  PRIMARY KEY (id),
  UNIQUE KEY uq_bs_no (batch_id, session_no),
  KEY ix_bs_start (batch_id, starts_at),
  CONSTRAINT fk_bs_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS batch_members (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  batch_id    INT UNSIGNED  NOT NULL,
  uid         VARCHAR(128)  NULL,                  -- linked on the student's first sign-in with this verified email
  email       VARCHAR(190)  NOT NULL,              -- lower case
  name        VARCHAR(120)  NOT NULL,
  phone       VARCHAR(20)   NULL,
  demo_id     BIGINT UNSIGNED NULL,                -- the demo booking they came from, if any
  created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bm_batch_email (batch_id, email),
  KEY ix_bm_uid (uid),
  CONSTRAINT fk_bm_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS batch_attendance (
  session_id  INT UNSIGNED  NOT NULL,
  member_id   INT UNSIGNED  NOT NULL,
  status      ENUM('present','absent','late') NOT NULL,
  marked_by   VARCHAR(128)  NOT NULL,              -- uid of the mentor or admin who marked it
  marked_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id, member_id),
  CONSTRAINT fk_ba_session FOREIGN KEY (session_id) REFERENCES batch_sessions (id) ON DELETE CASCADE,
  CONSTRAINT fk_ba_member FOREIGN KEY (member_id) REFERENCES batch_members (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
