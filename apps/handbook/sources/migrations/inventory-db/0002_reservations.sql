CREATE TABLE reservations (
  id                  uuid PRIMARY KEY,
  checkout_session_id uuid NOT NULL UNIQUE,
  sku                 text NOT NULL,
  quantity            integer NOT NULL,
  expires_at          timestamptz NOT NULL
);
COMMENT ON TABLE reservations IS 'Short-lived stock holds created during checkout. Expire after 10 minutes if the order is not placed.';
COMMENT ON COLUMN reservations.checkout_session_id IS 'One reservation set per checkout session; makes reserve calls idempotent.';
