CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Guest-facing restaurant profile and menu appearance (ported from MenuLister's Restaurant model).
CREATE TABLE restaurants (
  merchant_id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description varchar(500),
  logo_url text,
  cover_image_url text,
  cover_image_enabled boolean NOT NULL DEFAULT true,
  menu_header_image_url text,
  menu_header_image_enabled boolean NOT NULL DEFAULT true,
  menu_background_url text,
  menu_background_image_enabled boolean NOT NULL DEFAULT true,
  menu_background_opacity real NOT NULL DEFAULT 0.18,
  dish_layout text NOT NULL DEFAULT 'LIST' CHECK (dish_layout IN ('LIST', 'GRID', 'COMPACT')),
  dish_grid_columns int NOT NULL DEFAULT 2 CHECK (dish_grid_columns IN (2, 3)),
  category_position text NOT NULL DEFAULT 'TOP' CHECK (category_position IN ('TOP', 'BOTTOM', 'SIDE')),
  category_style text NOT NULL DEFAULT 'PILL' CHECK (category_style IN ('PILL', 'CIRCLE')),
  category_images boolean NOT NULL DEFAULT true,
  menu_font_size text NOT NULL DEFAULT 'MEDIUM' CHECK (menu_font_size IN ('SMALL', 'MEDIUM', 'LARGE')),
  dish_image_size text NOT NULL DEFAULT 'MEDIUM' CHECK (dish_image_size IN ('SMALL', 'MEDIUM', 'LARGE')),
  featured_card_style text NOT NULL DEFAULT 'CARD' CHECK (featured_card_style IN ('CARD', 'OVERLAY', 'ROUND')),
  featured_card_size text NOT NULL DEFAULT 'MEDIUM' CHECK (featured_card_size IN ('XSMALL', 'SMALL', 'MEDIUM')),
  menu_theme text NOT NULL DEFAULT 'CLASSIC' CHECK (menu_theme IN ('CLASSIC', 'AURORA', 'GRAPHIC')),
  accent_color text NOT NULL DEFAULT '#f97316',
  currency char(3) NOT NULL DEFAULT 'MYR',
  published boolean NOT NULL DEFAULT true,
  -- Kiosk look: attract-screen headline and image.
  kiosk_headline text NOT NULL DEFAULT 'Order here',
  kiosk_image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES restaurants(merchant_id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  image_url text,
  emoji text NOT NULL DEFAULT '🍽️',
  color text NOT NULL DEFAULT '#f97316',
  sort_order int NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX categories_merchant_idx ON categories (merchant_id, sort_order);

CREATE TABLE items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES restaurants(merchant_id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  description varchar(500),
  price numeric(12,2) NOT NULL CHECK (price >= 0),
  price_max numeric(12,2),
  price_unit text NOT NULL DEFAULT 'ITEM' CHECK (price_unit IN ('ITEM', 'SET', 'PIECE')),
  cost numeric(12,2) NOT NULL DEFAULT 0,
  sku text,
  barcode text,
  image_url text,
  emoji text NOT NULL DEFAULT '🍽️',
  color text NOT NULL DEFAULT '#f97316',
  tags text[] NOT NULL DEFAULT '{}',
  is_available boolean NOT NULL DEFAULT true,
  is_chef_special boolean NOT NULL DEFAULT false,
  is_spicy boolean NOT NULL DEFAULT false,
  is_popular boolean NOT NULL DEFAULT false,
  is_vegetarian boolean NOT NULL DEFAULT false,
  discount_percent int CHECK (discount_percent BETWEEN 0 AND 100),
  -- Where the dish can be sold: POS, QR, KIOSK.
  channels text[] NOT NULL DEFAULT '{POS,QR,KIOSK}',
  station text NOT NULL DEFAULT 'kitchen',
  track_stock boolean NOT NULL DEFAULT false,
  stock int NOT NULL DEFAULT 0,
  low_stock int NOT NULL DEFAULT 5,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX items_merchant_idx ON items (merchant_id, category_id, sort_order);
CREATE UNIQUE INDEX items_sku_idx ON items (merchant_id, sku) WHERE sku IS NOT NULL AND sku <> '';

-- Choices such as "Spice level" (pick 1) or "Add-ons" (pick up to 3).
CREATE TABLE modifier_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES restaurants(merchant_id) ON DELETE CASCADE,
  name text NOT NULL,
  min_select int NOT NULL DEFAULT 0,
  max_select int NOT NULL DEFAULT 1,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE modifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES modifier_groups(id) ON DELETE CASCADE,
  name text NOT NULL,
  price_delta numeric(12,2) NOT NULL DEFAULT 0,
  is_available boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0
);
CREATE INDEX modifiers_group_idx ON modifiers (group_id, sort_order);

CREATE TABLE item_modifier_groups (
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES modifier_groups(id) ON DELETE CASCADE,
  sort_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, group_id)
);

CREATE TABLE promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES restaurants(merchant_id) ON DELETE CASCADE,
  title text NOT NULL,
  description varchar(500),
  discount_label text NOT NULL DEFAULT '',
  promo_code text,
  image_url text,
  emoji text NOT NULL DEFAULT '🎉',
  color text NOT NULL DEFAULT '#f97316',
  show_on_menu boolean NOT NULL DEFAULT true,
  show_on_display boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX promotions_merchant_idx ON promotions (merchant_id, is_active);

-- Uploaded files (stored on disk under DATA_DIR/uploads).
CREATE TABLE uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  file_name text NOT NULL,
  mime text NOT NULL,
  size int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
