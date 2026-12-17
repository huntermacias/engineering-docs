-- Accessibility audit: every image needs alternative text. Backfilled from the product title.
UPDATE product_media m SET alt_text = p.default_title FROM products p WHERE p.id = m.product_id AND m.alt_text IS NULL;
ALTER TABLE product_media ALTER COLUMN alt_text SET NOT NULL;
