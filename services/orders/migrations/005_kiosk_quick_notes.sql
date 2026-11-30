-- Kiosk: one-tap cooking instructions guests can add to a dish (chosen in Admin → Settings → QR & kiosk).
ALTER TABLE settings ADD COLUMN IF NOT EXISTS kiosk_quick_notes jsonb NOT NULL DEFAULT '["Less spicy", "Extra spicy", "No onion", "No garlic", "Less oil", "Less sugar", "No ice", "Sauce on the side"]';
