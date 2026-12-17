CREATE TABLE stock_levels (
  sku          text NOT NULL,
  warehouse_id text NOT NULL,
  on_hand      integer NOT NULL DEFAULT 0,
  reserved     integer NOT NULL DEFAULT 0,
  available    integer GENERATED ALWAYS AS (on_hand - reserved) STORED,
  PRIMARY KEY (sku, warehouse_id),
  CONSTRAINT available_not_negative CHECK (on_hand >= reserved)
);
COMMENT ON TABLE stock_levels IS 'Units on hand and reserved, per SKU and warehouse.';
COMMENT ON COLUMN stock_levels.warehouse_id IS 'Warehouses serve one or more regions.';
COMMENT ON COLUMN stock_levels.reserved IS 'Held by open checkout reservations.';
COMMENT ON COLUMN stock_levels.available IS 'on_hand − reserved. Never negative; enforced by a check constraint.';
