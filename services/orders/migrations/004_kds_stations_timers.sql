-- Kitchen stations are managed per restaurant (Admin → Settings → Kitchen display), each with its own colour,
-- and every kitchen action is timed: when an item was started and finished, and by whom.
UPDATE settings SET kds = kds
  || '{"itemFlow": "start_done", "stations": [{"key": "kitchen", "name": "Kitchen", "color": "#dc2626"}, {"key": "bar", "name": "Bar / drinks", "color": "#0891b2"}, {"key": "grill", "name": "Grill", "color": "#ea580c"}, {"key": "dessert", "name": "Dessert", "color": "#db2777"}]}'::jsonb
  WHERE NOT kds ? 'stations';
ALTER TABLE settings ALTER COLUMN kds SET DEFAULT '{"colorBy": "type", "itemFlow": "start_done", "types": {"dine_in": "#2563eb", "takeaway": "#f97316", "delivery": "#9333ea"}, "channels": {"POS": "#475569", "QR": "#059669", "KIOSK": "#ca8a04", "MOBILE": "#0891b2"}, "stations": [{"key": "kitchen", "name": "Kitchen", "color": "#dc2626"}, {"key": "bar", "name": "Bar / drinks", "color": "#0891b2"}, {"key": "grill", "name": "Grill", "color": "#ea580c"}, {"key": "dessert", "name": "Dessert", "color": "#db2777"}]}';

ALTER TABLE orders ADD COLUMN IF NOT EXISTS kitchen_started_at timestamptz;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS kds_started_at timestamptz;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS kds_started_by text;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS kds_done_at timestamptz;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS kds_done_by text;
CREATE INDEX IF NOT EXISTS order_items_kds_done_idx ON order_items (merchant_id, kds_done_at) WHERE kds_done_at IS NOT NULL;
