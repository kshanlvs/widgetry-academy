-- Records which class reminders have gone out, so each one is sent once even if the server restarts.
CREATE TABLE IF NOT EXISTS batch_session_reminders (
  session_id  INT UNSIGNED  NOT NULL,
  kind        VARCHAR(16)   NOT NULL,              -- 'class' (email and push, about an hour before) or 'checkin' (push, when check-in opens)
  sent_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id, kind),
  CONSTRAINT fk_bsr_session FOREIGN KEY (session_id) REFERENCES batch_sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
