-- The course name a certificate was signed with, kept on the certificate itself. A certificate's signature
-- covers this name, so renaming a course later must never affect certificates already issued.
-- Existing certificates get the exact name they were signed with until now.
ALTER TABLE certificates ADD COLUMN course_label VARCHAR(160) NULL;

UPDATE certificates SET course_label = CASE course
  WHEN 'flutter-10-days' THEN 'Flutter in 10 Days'
  WHEN 'bloc-crash-course' THEN 'Bloc Crash Course'
  WHEN 'flutter-clean-architecture' THEN 'Flutter, Bloc & Clean Architecture'
  ELSE course END
WHERE course_label IS NULL;
