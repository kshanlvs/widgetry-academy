-- Demo class schedule: the time and meeting link sent to the student,
-- and when the email invitation went out (so it is never sent twice by accident).
ALTER TABLE demo_bookings
  ADD COLUMN scheduled_at    DATETIME     NULL,
  ADD COLUMN meeting_link    VARCHAR(300) NULL,
  ADD COLUMN invite_sent_at  TIMESTAMP    NULL;
