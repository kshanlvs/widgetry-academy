-- Additive only. How often a job was opened and its apply button pressed on the website, per day.
-- Counts only: nothing about who looked.
CREATE TABLE job_stats (
  job_id   INT UNSIGNED NOT NULL,
  day      DATE         NOT NULL,
  views    INT UNSIGNED NOT NULL DEFAULT 0,
  applies  INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (job_id, day),
  CONSTRAINT fk_job_stats_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
