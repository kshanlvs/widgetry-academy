-- Daily check-in code per session. Mentors or admins show it in class; students enter it in the app.
ALTER TABLE batch_sessions ADD COLUMN checkin_code CHAR(6) NULL;
ALTER TABLE batch_sessions ADD COLUMN checkin_code_at DATETIME NULL;
