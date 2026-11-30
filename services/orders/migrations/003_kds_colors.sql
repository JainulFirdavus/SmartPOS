-- Kitchen display ticket colours: colour tickets by order type (dine-in / takeaway / delivery) or by channel
-- (POS / QR / kiosk / mobile), with the colours chosen in Admin → Settings → Kitchen display.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS kds jsonb NOT NULL DEFAULT '{"colorBy": "type", "types": {"dine_in": "#2563eb", "takeaway": "#f97316", "delivery": "#9333ea"}, "channels": {"POS": "#475569", "QR": "#059669", "KIOSK": "#ca8a04", "MOBILE": "#0891b2"}}';
