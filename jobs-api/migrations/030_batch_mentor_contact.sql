-- Mentor contact for a batch, and the link each mentor was last emailed.
ALTER TABLE batches ADD COLUMN mentor_name VARCHAR(120) NULL;
ALTER TABLE batches ADD COLUMN mentor_email VARCHAR(190) NULL;
ALTER TABLE batches ADD COLUMN mentor_link_sent VARCHAR(400) NULL;
