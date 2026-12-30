export const SCHEMA = `
-- PostgreSQL. The rules live with the data, so every program obeys them.
CREATE TABLE books (
  id      integer PRIMARY KEY,
  title   text    NOT NULL,
  stock   integer NOT NULL CHECK (stock >= 0),
  version integer NOT NULL DEFAULT 1
);
CREATE TABLE orders (
  no      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,  -- unique
  book_id integer NOT NULL REFERENCES books,                -- a real book
  copies  integer NOT NULL CHECK (copies > 0),              -- never 'two'
  send_to text    NOT NULL
);

-- The temp can count parcels. Addresses aren't on the list.
CREATE ROLE warehouse_temp LOGIN;
GRANT SELECT (no, book_id, copies) ON orders TO warehouse_temp;`
export const TX = `
-- The clerk read book 2 a moment ago: stock 12, version 7.
BEGIN;
INSERT INTO orders (book_id, copies, send_to) VALUES (2, 1, 'York');
UPDATE books
   SET stock = stock - 1, version = version + 1
 WHERE id = 2 AND version = 7;       -- 0 rows changed: someone got there first

COMMIT;                              -- or ROLLBACK, read again and retry`
export const PY = `
import sqlite3

class Changed(Exception): ...

def sell(db: sqlite3.Connection, book: int, seen: int, town: str) -> None:
    with db:      # commits at the end, or undoes everything if an error is raised
        db.execute("INSERT INTO orders (book_id, copies, send_to) VALUES (?, 1, ?)", (book, town))
        done = db.execute(
            "UPDATE books SET stock = stock - 1, version = version + 1 WHERE id = ? AND version = ?",
            (book, seen))
        if done.rowcount == 0:
            raise Changed("read the book again and retry")`
