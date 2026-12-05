CREATE TABLE products (
  id text PRIMARY KEY,
  name text NOT NULL,
  price_centavos integer NOT NULL CHECK (price_centavos > 0),
  in_stock boolean NOT NULL DEFAULT true
);
