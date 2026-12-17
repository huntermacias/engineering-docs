-- Products, variants and translations.
CREATE TABLE products (
  id            text PRIMARY KEY,
  default_title text NOT NULL,
  brand         text NOT NULL,
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'retired')),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE products IS 'One row per product. The storefront only sees rows with status active.';
COMMENT ON COLUMN products.id IS 'Product id, p- followed by five digits.';
COMMENT ON COLUMN products.default_title IS 'English title, used when no translation exists for the requested language.';
COMMENT ON COLUMN products.status IS 'Only active products are served to the storefront.';
COMMENT ON COLUMN products.updated_at IS 'Last change to the product row or any of its variants.';

CREATE TABLE product_variants (
  sku        text PRIMARY KEY,
  product_id text NOT NULL REFERENCES products (id),
  label      text NOT NULL,
  position   integer NOT NULL DEFAULT 0
);
COMMENT ON TABLE product_variants IS 'Purchasable variants (size, colour) of a product. Stock and prices are per variant SKU.';
COMMENT ON COLUMN product_variants.sku IS 'Stock keeping unit, e.g. FJ-RJ-M-NVY.';
COMMENT ON COLUMN product_variants.label IS 'Customer-facing variant label, e.g. M · Navy.';
COMMENT ON COLUMN product_variants.position IS 'Display order.';

CREATE TABLE product_translations (
  product_id text NOT NULL REFERENCES products (id),
  locale     text NOT NULL CHECK (locale IN ('en', 'de', 'nb')),
  title      text NOT NULL,
  PRIMARY KEY (product_id, locale)
);
COMMENT ON TABLE product_translations IS 'Localised titles and descriptions, one row per product and locale.';
COMMENT ON COLUMN product_translations.locale IS 'BCP 47 language tag.';
COMMENT ON COLUMN product_translations.title IS 'Localised title.';

CREATE INDEX product_variants_product_id ON product_variants (product_id);
