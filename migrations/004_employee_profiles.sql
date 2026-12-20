ALTER TABLE staff
  ADD COLUMN full_name text CHECK (length(trim(full_name)) BETWEEN 1 AND 100),
  ADD COLUMN birth_date date,
  ADD COLUMN phone text CHECK (length(phone) BETWEEN 1 AND 32);
