export const SQL = `
-- Sorted by author, then by price. Answers "books by Cole", with or without a price.
-- CONCURRENTLY builds it without stopping writes. It takes longer.
CREATE INDEX CONCURRENTLY books_author_price ON books (author, price);

-- Covering: the title is carried along, so the table needn't be read.
CREATE INDEX books_price ON books (price) INCLUDE (title);

-- Sparse: the first and last date in each block of pages.
CREATE INDEX orders_day ON orders USING brin (placed_at);`
export const PLAN = `
-- Ask what the database really did.
EXPLAIN (ANALYZE, BUFFERS)
SELECT title, price FROM books WHERE author = 'Cole' AND price < 10;

--  "Seq Scan"           it read the whole table
--  "Index Scan"         it walked the tree, then fetched rows
--  "Index Only Scan"    the index held everything it needed
--  "Buffers: ..."       how many pages that took`
export const UNUSED = `
-- Indexes nothing has used since the counters were last reset.
-- Look on the followers too, and wait for a month end before you drop one.
SELECT relname AS table_name, indexrelname AS index_name,
       pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes
WHERE idx_scan = 0
ORDER BY pg_relation_size(indexrelid) DESC;`
