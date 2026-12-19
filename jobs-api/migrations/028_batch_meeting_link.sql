-- One meeting link per batch (Google Meet, Zoom, etc.). Shown only to the batch's students and its assigned mentor.
ALTER TABLE batches ADD COLUMN meeting_link VARCHAR(400) NULL;
