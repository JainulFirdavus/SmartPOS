-- Promotions can also be shown on the self-ordering kiosk (welcome screen carousel and offer cards).
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS show_on_kiosk boolean NOT NULL DEFAULT true;
