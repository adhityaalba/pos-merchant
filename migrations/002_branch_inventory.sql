-- NULL preserves pre-inventory items and services until an opening count is recorded.
ALTER TABLE products ADD COLUMN stock integer CHECK (stock >= 0);

CREATE TABLE stock_movements (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id uuid NOT NULL, product_id uuid NOT NULL, staff_id uuid NOT NULL REFERENCES staff,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  kind text NOT NULL, delta integer NOT NULL, balance integer NOT NULL CHECK (balance >= 0),
  note text, sale_id uuid, request_id uuid UNIQUE,
  FOREIGN KEY (product_id,branch_id) REFERENCES products(id,branch_id),
  FOREIGN KEY (sale_id,product_id) REFERENCES sale_lines(sale_id,product_id),
  UNIQUE(sale_id,product_id),
  CHECK (
    (kind='sale' AND delta<0 AND sale_id IS NOT NULL AND request_id IS NULL AND note IS NULL) OR
    (sale_id IS NULL AND request_id IS NOT NULL AND length(trim(note))>0 AND note IS NOT NULL AND
      ((kind='opening' AND delta>=0 AND balance=delta) OR (kind='receive' AND delta>0) OR
       (kind='remove' AND delta<0)))
  )
);
CREATE INDEX stock_movements_branch_page ON stock_movements(branch_id,seq DESC);
