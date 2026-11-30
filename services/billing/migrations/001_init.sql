CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE plans (
  code text PRIMARY KEY,
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  monthly_price numeric(12,2) NOT NULL,
  yearly_price numeric(12,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'MYR',
  features text[] NOT NULL DEFAULT '{}',
  limits jsonb NOT NULL DEFAULT '{}',
  highlight boolean NOT NULL DEFAULT false,
  is_public boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE addons (
  code text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  monthly_price numeric(12,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'MYR',
  features text[] NOT NULL DEFAULT '{}',
  limits_delta jsonb NOT NULL DEFAULT '{}',
  per_unit boolean NOT NULL DEFAULT false,
  is_public boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
  merchant_id uuid PRIMARY KEY,
  plan_code text NOT NULL REFERENCES plans(code),
  cycle text NOT NULL DEFAULT 'monthly' CHECK (cycle IN ('monthly', 'yearly')),
  status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'past_due', 'suspended', 'cancelled')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  grace_days int NOT NULL DEFAULT 7,
  -- Super admin per-merchant tweaks on top of the plan.
  features_add text[] NOT NULL DEFAULT '{}',
  features_remove text[] NOT NULL DEFAULT '{}',
  limits_override jsonb NOT NULL DEFAULT '{}',
  custom_price numeric(12,2),
  notes text,
  last_reminder_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscription_addons (
  merchant_id uuid NOT NULL REFERENCES subscriptions(merchant_id) ON DELETE CASCADE,
  addon_code text NOT NULL REFERENCES addons(code),
  quantity int NOT NULL DEFAULT 1 CHECK (quantity > 0),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, addon_code)
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES subscriptions(merchant_id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'MYR',
  method text NOT NULL DEFAULT 'bank_transfer' CHECK (method IN ('cash', 'bank_transfer', 'card', 'online', 'other')),
  reference text,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  notes text,
  recorded_by text,
  paid_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_merchant_idx ON payments (merchant_id, paid_at DESC);

-- Plan changes a merchant asks for from the portal; the super admin confirms them after payment.
CREATE TABLE change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES subscriptions(merchant_id) ON DELETE CASCADE,
  plan_code text REFERENCES plans(code),
  cycle text,
  addons jsonb NOT NULL DEFAULT '[]',
  message text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'declined')),
  requested_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

-- Demo / sales leads from the pricing page form.
CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  email text,
  restaurant_name text,
  area text,
  plan_code text,
  message text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'won', 'lost')),
  created_at timestamptz NOT NULL DEFAULT now()
);
