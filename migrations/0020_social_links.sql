-- Module 35: the shop's X (Twitter) page beside Instagram and Facebook in Shop details, and the
-- three pages the owner sent (17 Dec 2026) filled in where Shop details has none yet. A link the
-- owner already typed is never replaced. Add-only: the previous release never reads x_url.
ALTER TABLE shop_settings ADD COLUMN x_url TEXT NOT NULL DEFAULT '' CHECK (x_url = '' OR x_url LIKE 'https://%');

-- The audit entry first, while the old values can still be read.
INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
SELECT CAST(strftime('%s', 'now') AS INTEGER) * 1000, NULL, 'settings.updated', NULL, NULL,
       json_object(
         'changes', json_patch(json_patch(
           CASE WHEN instagram_url = '' THEN json_object('instagramUrl', json_array('', 'https://www.instagram.com/srivishnu.xiaomi/')) ELSE '{}' END,
           CASE WHEN facebook_url = '' THEN json_object('facebookUrl', json_array('', 'https://www.facebook.com/people/Xiaomi-store-Thuraiyur/61559445590862/')) ELSE '{}' END),
           json_object('xUrl', json_array('', 'https://x.com/srivishnuxiaomi'))),
         'source', 'migration 0020')
  FROM shop_settings WHERE id = 1;

UPDATE shop_settings SET
  instagram_url = CASE WHEN instagram_url = '' THEN 'https://www.instagram.com/srivishnu.xiaomi/' ELSE instagram_url END,
  facebook_url = CASE WHEN facebook_url = '' THEN 'https://www.facebook.com/people/Xiaomi-store-Thuraiyur/61559445590862/' ELSE facebook_url END,
  x_url = 'https://x.com/srivishnuxiaomi',
  updated_at = MAX(updated_at + 1, CAST(strftime('%s', 'now') AS INTEGER) * 1000)
WHERE id = 1;
