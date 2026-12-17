-- Module 33: several daily offers in one pop-up. Up to three live offers show as slides, in the
-- order the owner sets (1 first). Add-only: the previous release never reads the column, and its
-- inserts take the default.
ALTER TABLE daily_offers ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 1 CHECK (sort_order BETWEEN 1 AND 9);
