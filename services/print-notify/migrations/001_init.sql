CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Daily sales report email per restaurant (ported from POS MailConfig; SMTP itself is platform-wide in .env).
CREATE TABLE mail_configs (
  merchant_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  recipients text[] NOT NULL DEFAULT '{}',
  send_time text NOT NULL DEFAULT '22:00' CHECK (send_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  last_sent_date text,
  last_sent_at timestamptz,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE print_jobs (
  id bigserial PRIMARY KEY,
  merchant_id uuid NOT NULL,
  kind text NOT NULL,
  target text,
  ref text,
  ok boolean NOT NULL,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX print_jobs_merchant_idx ON print_jobs (merchant_id, created_at DESC);

CREATE TABLE email_log (
  id bigserial PRIMARY KEY,
  merchant_id uuid,
  recipients text[] NOT NULL,
  subject text NOT NULL,
  ok boolean NOT NULL,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
