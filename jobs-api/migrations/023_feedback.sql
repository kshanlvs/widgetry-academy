-- Student feedback: a 1–5 rating, the course, and a short comment.
-- Only comments an admin has approved are shown on the site.
CREATE TABLE IF NOT EXISTS feedback (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uid         VARCHAR(128)    NULL,                 -- set when the person was signed in
  name        VARCHAR(60)     NULL,
  course      VARCHAR(40)     NOT NULL,
  rating      TINYINT         NOT NULL,             -- 1 to 5 stars
  comment     TEXT            NOT NULL,
  approved    TINYINT(1)      NOT NULL DEFAULT 0,
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY feedback_approved (approved, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
