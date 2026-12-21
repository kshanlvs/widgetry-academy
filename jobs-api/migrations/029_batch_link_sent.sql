-- The meeting link each student was last emailed. A student is emailed again only when the batch's link changes.
ALTER TABLE batch_members ADD COLUMN link_sent VARCHAR(400) NULL;
