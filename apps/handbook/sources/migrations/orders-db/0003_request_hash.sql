-- Detect an Idempotency-Key reused with a different body.
ALTER TABLE orders ADD COLUMN request_hash text NOT NULL DEFAULT '';
COMMENT ON COLUMN orders.request_hash IS 'Hash of the request body, used to detect a reused key with a different body.';
