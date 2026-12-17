CREATE TABLE product_media (
  product_id text NOT NULL REFERENCES products (id),
  path       text NOT NULL
);
COMMENT ON TABLE product_media IS 'Image references for products. Files live in object storage; this table stores paths only.';
COMMENT ON COLUMN product_media.path IS 'Object path below the image CDN base URL.';
