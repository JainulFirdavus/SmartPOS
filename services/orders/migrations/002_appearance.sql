-- Portal look per restaurant: the admin dashboard and the POS each choose Aurora (MenuLister's glass and
-- gradient style) or Classic, light / dark / system mode, and an accent colour.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS appearance jsonb NOT NULL DEFAULT '{"admin": {"style": "aurora", "mode": "light", "accent": "#f97316"}, "pos": {"style": "classic", "mode": "dark", "accent": "#f97316"}}';

-- POS layout options from the original POS app: category menu position and size, order panel width.
UPDATE settings SET pos_layout = '{"menuPosition": "left", "menuSize": "md", "cartWidth": "md"}'::jsonb || pos_layout;
ALTER TABLE settings ALTER COLUMN pos_layout SET DEFAULT '{"view": "grid", "tileSize": "md", "showStock": true, "showImages": true, "menuPosition": "left", "menuSize": "md", "cartWidth": "md"}';
