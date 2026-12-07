ALTER TABLE tracker_attachments DROP CONSTRAINT IF EXISTS tracker_attachments_category_check;
ALTER TABLE tracker_attachments ADD CONSTRAINT tracker_attachments_category_check
CHECK (category IN ('template', 'received', 'amended', 'uploaded', 'upload-result', 'confirmation-sent', 'confirmation', 'other'));

ALTER TABLE tracker_opening_attachments DROP CONSTRAINT IF EXISTS tracker_opening_attachments_category_check;
ALTER TABLE tracker_opening_attachments ADD CONSTRAINT tracker_opening_attachments_category_check
CHECK (category IN ('template', 'received', 'amended', 'uploaded', 'upload-result', 'confirmation-sent', 'confirmation', 'other'));
