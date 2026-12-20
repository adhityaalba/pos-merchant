CREATE TABLE IF NOT EXISTS merchants (
  client_id uuid PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL,
  db_name text NOT NULL UNIQUE, sealed_connection text NOT NULL,
  state text NOT NULL CHECK(state IN ('preparing','ready')), schema_version text
);
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE,
  username text UNIQUE, password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  account_id uuid NOT NULL REFERENCES accounts, client_id uuid NOT NULL REFERENCES merchants,
  staff_id uuid NOT NULL, PRIMARY KEY(account_id, client_id), UNIQUE(client_id,staff_id)
);
CREATE TABLE IF NOT EXISTS owner_sessions (
  token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts,
  client_id uuid, expires_at timestamptz NOT NULL,
  FOREIGN KEY(account_id,client_id) REFERENCES memberships(account_id,client_id)
);
CREATE TABLE IF NOT EXISTS activation_requests (
  code_hash text PRIMARY KEY, request_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS attempt_windows(scope text PRIMARY KEY,bucket timestamptz NOT NULL,attempts int NOT NULL);
