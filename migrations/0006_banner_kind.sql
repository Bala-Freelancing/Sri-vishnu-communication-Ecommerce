-- Module 6: "New launch" is separate from ordinary banners.
-- kind 'banner' = a normal product banner; 'launch' = a new-model launch (launch date, video, Book now).
-- Added with a default, so the previous release keeps working on this schema.
ALTER TABLE banners ADD COLUMN kind TEXT NOT NULL DEFAULT 'banner' CHECK (kind IN ('banner', 'launch'));
-- Anything already saved with a launch date or video was meant as a launch.
UPDATE banners SET kind = 'launch' WHERE launch_at IS NOT NULL OR video_key <> '';
CREATE INDEX idx_banners_kind ON banners (kind, position);
