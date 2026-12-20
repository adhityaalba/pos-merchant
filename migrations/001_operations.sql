-- An installation hosts exactly one business. The central client UUID is permanent.
CREATE TABLE business (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  client_id uuid NOT NULL UNIQUE, name text NOT NULL,
  installation_token text NOT NULL, rights jsonb NOT NULL
);
CREATE TABLE branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
  code text UNIQUE NOT NULL, slot integer NOT NULL UNIQUE CHECK(slot>0)
);
CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid NOT NULL REFERENCES branches,
  name text NOT NULL, price integer NOT NULL CHECK (price BETWEEN 1 AND 100000000),
  UNIQUE(branch_id,name), UNIQUE(id,branch_id)
);
CREATE TABLE staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL,
  password_hash text NOT NULL, branch_id uuid REFERENCES branches,
  UNIQUE(id,branch_id)
);
CREATE UNIQUE INDEX one_owner ON staff ((true)) WHERE branch_id IS NULL;
CREATE TABLE sessions (
  token_hash text PRIMARY KEY, staff_id uuid NOT NULL REFERENCES staff,
  expires_at timestamptz NOT NULL, terminal_slot integer UNIQUE CHECK (terminal_slot > 0)
);
CREATE TABLE sales (
  id uuid PRIMARY KEY, branch_id uuid NOT NULL REFERENCES branches,
  staff_id uuid NOT NULL, paid_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  total bigint NOT NULL CHECK(total>0), request jsonb NOT NULL,
  FOREIGN KEY(staff_id,branch_id) REFERENCES staff(id,branch_id),
  UNIQUE(id,branch_id)
);
CREATE INDEX sales_day ON sales(paid_at,branch_id);
CREATE TABLE sale_lines (
  sale_id uuid NOT NULL, branch_id uuid NOT NULL, product_id uuid NOT NULL,
  name text NOT NULL, price integer NOT NULL CHECK(price>0),
  qty integer NOT NULL CHECK(qty BETWEEN 1 AND 999),
  PRIMARY KEY(sale_id,product_id),
  FOREIGN KEY(sale_id,branch_id) REFERENCES sales(id,branch_id),
  FOREIGN KEY(product_id,branch_id) REFERENCES products(id,branch_id)
);
CREATE TABLE login_window (owner boolean PRIMARY KEY, bucket timestamptz NOT NULL, attempts int NOT NULL);
