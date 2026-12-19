-- Batch mentors now come from the existing mentor directory (interviewers, managed in the admin Mentors tab),
-- instead of a separate teaching_mentors list. A mentor is one account: no second add, no email matching.

-- Same collation as interviewers.uid, or the foreign key below is rejected (ER_FK_INCOMPATIBLE_COLUMNS)
ALTER TABLE batches ADD COLUMN mentor_uid VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NULL AFTER course;

-- Carry over any batch that already has a mentor who is in the directory
UPDATE batches b
  JOIN teaching_mentors t ON t.id = b.mentor_id
  JOIN interviewers i ON i.uid = t.uid
   SET b.mentor_uid = t.uid;

ALTER TABLE batches DROP FOREIGN KEY fk_batches_mentor;
ALTER TABLE batches DROP INDEX ix_batches_mentor;
ALTER TABLE batches DROP COLUMN mentor_id;
ALTER TABLE batches ADD KEY ix_batches_mentor (mentor_uid);
ALTER TABLE batches ADD CONSTRAINT fk_batches_mentor FOREIGN KEY (mentor_uid) REFERENCES interviewers (uid) ON DELETE SET NULL;

DROP TABLE IF EXISTS teaching_mentors;
