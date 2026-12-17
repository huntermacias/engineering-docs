-- Fixture for `strata impact` (not applied to the handbook). A tidy-up that
-- looks harmless in review: the column is renamed to match the translations table.
ALTER TABLE products RENAME COLUMN default_title TO base_title;
