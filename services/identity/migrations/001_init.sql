CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- A merchant is one customer account (a restaurant business). Outlets are its branches.
CREATE TABLE merchants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  legal_name text,
  registration_no text,
  email text,
  phone text,
  address text,
  timezone text NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE outlets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  name text NOT NULL,
  address text,
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outlets_merchant_idx ON outlets (merchant_id);

-- Everyone who signs in. Super admins have no merchant. Staff may sign in with email+password, a POS PIN, or both.
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid REFERENCES merchants(id) ON DELETE CASCADE,
  outlet_id uuid REFERENCES outlets(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text,
  phone text,
  password_hash text,
  pin_hash text,
  pin_lookup text, -- HMAC of the PIN so a PIN can be found without trying every hash; unique per merchant
  role text NOT NULL CHECK (role IN ('super_admin', 'owner', 'manager', 'cashier', 'waiter', 'kitchen')),
  color text NOT NULL DEFAULT '#f97316',
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (role = 'super_admin' OR merchant_id IS NOT NULL)
);
CREATE UNIQUE INDEX users_email_idx ON users (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX users_pin_idx ON users (merchant_id, pin_lookup) WHERE pin_lookup IS NOT NULL;
CREATE INDEX users_merchant_idx ON users (merchant_id);

-- Paired hardware: POS terminals, mobile POS, kiosks, kitchen/order displays, customer displays.
CREATE TABLE devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  outlet_id uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('POS', 'MOBILE_POS', 'KIOSK', 'KDS', 'ODS', 'DISPLAY')),
  name text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  paired_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  user_agent text
);
CREATE INDEX devices_merchant_idx ON devices (merchant_id, type);

CREATE TABLE pairing_codes (
  code text PRIMARY KEY,
  merchant_id uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  outlet_id uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  type text NOT NULL,
  name text NOT NULL,
  created_by text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  device_id uuid
);

CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  merchant_id uuid,
  actor_id uuid,
  actor_name text,
  action text NOT NULL,
  target text,
  meta jsonb NOT NULL DEFAULT '{}',
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_merchant_idx ON audit_logs (merchant_id, created_at DESC);
CREATE INDEX audit_created_idx ON audit_logs (created_at DESC);
