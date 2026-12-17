-- API 1.9: brand became a display name; the brand entity moved to the brand service.
ALTER TABLE products RENAME COLUMN brand TO brand_name;
COMMENT ON COLUMN products.brand_name IS 'Display brand.';
