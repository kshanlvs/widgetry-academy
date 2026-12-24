-- Additive only. Who accepted the job posting terms, which version, and when. One row each time a job is posted, edited or reposted.
CREATE TABLE job_terms_acceptances (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  job_id       INT UNSIGNED NOT NULL,
  uid          VARCHAR(128) NOT NULL,
  version      VARCHAR(20)  NOT NULL,                  -- the "Last updated" date of jobs-terms.html
  accepted_at  DATETIME     NOT NULL,                  -- UTC
  PRIMARY KEY (id),
  KEY idx_job_terms_job (job_id),
  CONSTRAINT fk_job_terms_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
