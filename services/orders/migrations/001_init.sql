CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Store, tax, receipt, payment, printer and channel settings (ported from POS Setting).
CREATE TABLE settings (
  merchant_id uuid PRIMARY KEY,
  store_name text NOT NULL,
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  currency char(3) NOT NULL DEFAULT 'MYR',
  timezone text NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  tax_label text NOT NULL DEFAULT 'SST',
  tax_number text NOT NULL DEFAULT '',
  service_charge_rate numeric(5,2) NOT NULL DEFAULT 0,
  cash_rounding boolean NOT NULL DEFAULT true,
  payment_methods jsonb NOT NULL DEFAULT '{"cash": true, "card": true, "qr": true}',
  duitnow_qr_image text NOT NULL DEFAULT '',
  receipt_footer text NOT NULL DEFAULT 'Terima kasih! Thank you.',
  ticker text NOT NULL DEFAULT '',
  default_order_type text NOT NULL DEFAULT 'dine_in',
  qr_auto_accept boolean NOT NULL DEFAULT false,
  qr_require_name boolean NOT NULL DEFAULT false,
  qr_allow_takeaway boolean NOT NULL DEFAULT true,
  kiosk_dine_in boolean NOT NULL DEFAULT true,
  kiosk_auto_accept boolean NOT NULL DEFAULT false,
  pos_theme text NOT NULL DEFAULT 'service',
  pos_layout jsonb NOT NULL DEFAULT '{"view": "grid", "tileSize": "md", "showStock": true, "showImages": true}',
  printer jsonb NOT NULL DEFAULT '{"mode": "browser", "width": 80, "autoPrint": false, "openDrawerOnCash": true, "drawerPin": 0, "host": "", "port": 9100, "kitchenMode": "none", "kitchenHost": "", "kitchenPort": 9100}',
  loyalty jsonb NOT NULL DEFAULT '{"enabled": true, "pointsPerCurrency": 1, "redeemValue": 0.01}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  name text NOT NULL,
  area text NOT NULL DEFAULT 'Main',
  seats int NOT NULL DEFAULT 4,
  qr_token text NOT NULL UNIQUE,
  rfid_uid text,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tables_merchant_idx ON tables (merchant_id, outlet_id, sort_order);
CREATE UNIQUE INDEX tables_rfid_idx ON tables (merchant_id, rfid_uid) WHERE rfid_uid IS NOT NULL;

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  name text NOT NULL DEFAULT '',
  phone text NOT NULL,
  email text,
  points int NOT NULL DEFAULT 0,
  visits int NOT NULL DEFAULT 0,
  total_spent numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  last_visit_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, phone)
);

-- A bill (POS "tab") collects every order for a table or a takeaway until it is paid.
CREATE TABLE bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  table_id uuid REFERENCES tables(id) ON DELETE SET NULL,
  label text NOT NULL,
  type text NOT NULL DEFAULT 'dine_in' CHECK (type IN ('dine_in', 'takeaway', 'delivery')),
  guests int NOT NULL DEFAULT 1,
  note text,
  is_split boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled', 'merged')),
  merged_into uuid,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  opened_by text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by text,
  invoice_id uuid,
  version int NOT NULL DEFAULT 1
);
CREATE INDEX bills_open_idx ON bills (merchant_id, outlet_id) WHERE status = 'open';
CREATE UNIQUE INDEX bills_one_open_per_table ON bills (table_id) WHERE status = 'open' AND NOT is_split AND table_id IS NOT NULL;

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  bill_id uuid REFERENCES bills(id) ON DELETE SET NULL,
  number text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('POS', 'QR', 'KIOSK', 'MOBILE')),
  type text NOT NULL CHECK (type IN ('dine_in', 'takeaway', 'delivery')),
  table_id uuid REFERENCES tables(id) ON DELETE SET NULL,
  table_name text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'rejected', 'cancelled')),
  customer_name text,
  customer_phone text,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  note text,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  tracking_token text NOT NULL UNIQUE,
  device_id uuid,
  created_by text,
  reject_reason text,
  stock_reserved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_merchant_status_idx ON orders (merchant_id, outlet_id, status, created_at DESC);
CREATE INDEX orders_bill_idx ON orders (bill_id);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  merchant_id uuid NOT NULL,
  item_id uuid,
  name text NOT NULL,
  category_id uuid,
  qty int NOT NULL CHECK (qty >= 0),
  base_price numeric(12,2) NOT NULL,
  unit_price numeric(12,2) NOT NULL,
  modifiers jsonb NOT NULL DEFAULT '[]',
  total numeric(12,2) NOT NULL,
  cost numeric(12,2) NOT NULL DEFAULT 0,
  station text NOT NULL DEFAULT 'kitchen',
  note text,
  track_stock boolean NOT NULL DEFAULT false,
  custom boolean NOT NULL DEFAULT false,
  kds_done boolean NOT NULL DEFAULT false,
  voided_qty int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_items_order_idx ON order_items (order_id);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  number text NOT NULL,
  bill_id uuid,
  order_type text NOT NULL,
  table_name text,
  order_numbers text[] NOT NULL DEFAULT '{}',
  channels text[] NOT NULL DEFAULT '{}',
  items jsonb NOT NULL,
  subtotal numeric(12,2) NOT NULL,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  service_charge numeric(12,2) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  tax_label text NOT NULL DEFAULT 'SST',
  tax numeric(12,2) NOT NULL DEFAULT 0,
  rounding numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL,
  cost numeric(12,2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL,
  paid numeric(12,2) NOT NULL,
  change numeric(12,2) NOT NULL DEFAULT 0,
  cashier_id uuid,
  cashier_name text,
  customer_id uuid,
  points_earned int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'void')),
  void_reason text,
  voided_at timestamptz,
  voided_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, number)
);
CREATE INDEX invoices_merchant_created_idx ON invoices (merchant_id, created_at DESC);

CREATE TABLE counters (
  merchant_id uuid NOT NULL,
  key text NOT NULL,
  seq int NOT NULL DEFAULT 0,
  PRIMARY KEY (merchant_id, key)
);

CREATE TABLE drawer_events (
  id bigserial PRIMARY KEY,
  merchant_id uuid NOT NULL,
  outlet_id uuid,
  reason text NOT NULL CHECK (reason IN ('sale', 'no_sale', 'test')),
  note text,
  invoice_number text,
  amount numeric(12,2),
  user_name text,
  device text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX drawer_merchant_idx ON drawer_events (merchant_id, created_at DESC);

CREATE TABLE shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  device_id uuid,
  opened_by text NOT NULL,
  opening_cash numeric(12,2) NOT NULL DEFAULT 0,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by text,
  counted_cash numeric(12,2),
  expected_cash numeric(12,2),
  cash_sales numeric(12,2),
  card_sales numeric(12,2),
  qr_sales numeric(12,2),
  invoice_count int,
  notes text
);
CREATE INDEX shifts_merchant_idx ON shifts (merchant_id, opened_at DESC);

CREATE TABLE feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  customer_name text,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_merchant_idx ON feedback (merchant_id, created_at DESC);
