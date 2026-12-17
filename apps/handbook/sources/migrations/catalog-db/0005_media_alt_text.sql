ALTER TABLE product_media ADD COLUMN alt_text text;
COMMENT ON COLUMN product_media.alt_text IS 'Alternative text, English only today.';
