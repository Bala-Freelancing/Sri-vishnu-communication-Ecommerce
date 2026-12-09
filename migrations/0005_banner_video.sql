-- Module 5: an optional launch video on a banner.
-- video_key is the R2 object name ("<32 hex>.mp4|webm"), never a link; '' means no video.
-- Added with a default, so the previous release keeps working on this schema.
ALTER TABLE banners ADD COLUMN video_key TEXT NOT NULL DEFAULT ''
  CHECK (video_key = '' OR (length(video_key) BETWEEN 36 AND 37 AND substr(video_key, 33, 1) = '.'));
