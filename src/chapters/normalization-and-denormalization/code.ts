export const TABLES = `
CREATE TABLE publishers (id text PRIMARY KEY, name text NOT NULL UNIQUE);
CREATE TABLE books (
  id           text PRIMARY KEY,
  title        text NOT NULL,
  price        numeric(8,2) NOT NULL,
  publisher_id text NOT NULL REFERENCES publishers   -- P9 is refused if there is no P9
);
CREATE TABLE readers (id text PRIMARY KEY, town text);
CREATE TABLE orders  (id bigint PRIMARY KEY, reader_id text NOT NULL REFERENCES readers);
CREATE TABLE order_lines (
  order_id bigint REFERENCES orders,
  book_id  text   REFERENCES books,
  paid     numeric(8,2) NOT NULL,                    -- what this reader paid, for good
  PRIMARY KEY (order_id, book_id)
);`
export const COPY = `
-- The copy. publishers.name is still the original.
BEGIN;
ALTER TABLE books ADD COLUMN publisher_name text;
UPDATE books b SET publisher_name = p.name FROM publishers p WHERE p.id = b.publisher_id;
COMMIT;

-- A rename now changes both places, or neither.
-- Setting publisher_name when a book is added or moves publisher is still up to us.
BEGIN;
UPDATE publishers SET name = 'Tern & Vale' WHERE id = 'P1';
UPDATE books SET publisher_name = 'Tern & Vale' WHERE publisher_id = 'P1';
COMMIT;`
export const CHECK = `
-- Run this every night. It should find nothing.
SELECT b.id, b.publisher_name AS copy, p.name AS original
FROM books b JOIN publishers p ON p.id = b.publisher_id
WHERE b.publisher_name IS DISTINCT FROM p.name;`
