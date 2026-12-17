CREATE TABLE orders (
  id              text PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  customer_email  text NOT NULL,
  status          text NOT NULL CHECK (status IN ('placed', 'paid', 'shipped', 'cancelled')),
  payment_status  text NOT NULL CHECK (payment_status IN ('authorised', 'captured', 'voided')),
  total_minor     bigint NOT NULL,
  currency        char(3) NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE orders IS 'System of record for orders. One row per placed order.';
COMMENT ON COLUMN orders.id IS 'Order id, o- followed by eight characters.';
COMMENT ON COLUMN orders.idempotency_key IS 'Client-supplied key. A repeat with the same key returns this order.';
COMMENT ON COLUMN orders.customer_email IS 'PII: Contact email. Masked in logs.';
COMMENT ON COLUMN orders.total_minor IS 'Sum of order_lines.line_total_minor at placement.';

CREATE TABLE order_lines (
  order_id         text NOT NULL REFERENCES orders (id),
  sku              text NOT NULL,
  quantity         integer NOT NULL CHECK (quantity > 0),
  unit_price_minor bigint NOT NULL,
  line_total_minor bigint NOT NULL
);
COMMENT ON TABLE order_lines IS 'Items of an order, with the price that was charged at placement.';
COMMENT ON COLUMN order_lines.unit_price_minor IS 'Price quoted at placement, not the current price.';
