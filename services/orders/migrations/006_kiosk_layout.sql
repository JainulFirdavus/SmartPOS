-- Kiosk screen look per restaurant: theme, font, size, grid, cards, category bar and dish popup.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS kiosk_layout jsonb NOT NULL DEFAULT '{}';
