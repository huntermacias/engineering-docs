-- ADR-0004: transactional outbox.
CREATE TABLE outbox (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aggregate_id text NOT NULL,
  type         text NOT NULL,
  payload      jsonb NOT NULL,
  published_at timestamptz
);
COMMENT ON TABLE outbox IS 'Transactional outbox. Order events are written in the same transaction as the order and relayed to order-events.';
COMMENT ON COLUMN outbox.aggregate_id IS 'Order id; used as the message key.';
COMMENT ON COLUMN outbox.type IS 'OrderPlaced, OrderPaid, …';
COMMENT ON COLUMN outbox.published_at IS 'Null until the relay has published the event.';
CREATE INDEX outbox_unpublished ON outbox (id) WHERE published_at IS NULL;
