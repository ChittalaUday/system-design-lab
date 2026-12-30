export const SQL = `
-- PostgreSQL can show another database's tables as if they were its own.
CREATE EXTENSION postgres_fdw;
CREATE SERVER stock_db FOREIGN DATA WRAPPER postgres_fdw
  OPTIONS (host 'stock.internal', dbname 'stock', connect_timeout '3');
CREATE USER MAPPING FOR report SERVER stock_db OPTIONS (user 'report_reader', password '...');

CREATE SCHEMA stock;
IMPORT FOREIGN SCHEMA public LIMIT TO (shelf) FROM SERVER stock_db INTO stock;
-- The same again for orders and reviews.

SET statement_timeout = '12s';       -- never wait for ever
EXPLAIN (VERBOSE)                    -- "Remote SQL" shows what is really sent
SELECT s.title_id, s.copies, o.sold
  FROM stock.shelf s
  JOIN (SELECT title_id, count(*) AS sold FROM orders.lines
         WHERE sold_on >= '2026-01-01' GROUP BY title_id) o USING (title_id);`
export const TS = `
type Part<T> = { state: 'fresh' | 'dated' | 'missing'; at?: Date; rows: T[] }

async function ask<T>(name: string, run: (s: AbortSignal) => Promise<T[]>): Promise<Part<T>> {
  try {
    const rows = await run(AbortSignal.timeout(12_000))   // the driver must stop on this signal
    return { state: 'fresh', at: new Date(), rows }
  } catch {
    const copy = await savedCopy<T>(name)                 // kept by the report service itself
    return copy ? { state: 'dated', at: copy.at, rows: copy.rows } : { state: 'missing', rows: [] }
  }
}

// All at once: the report takes as long as the slowest answer, not as long as the sum.
const [sold, stars, shelf] = await Promise.all([
  ask('orders', s => orders.soldPerTitle(2026, s)),
  ask('reviews', s => reviews.starsPerTitle(2026, s)),
  ask('stock', s => stock.copiesPerTitle(s)),
])
if (sold.state === 'missing') throw new Error('No orders, no report')
return { rows: join(sold, stars, shelf), notes: [sold, stars, shelf].map(p => [p.state, p.at]) }`
export const PY = `
# Small answer first: it becomes the filter for the big table.
def poorly_rated_but_popular(reviews, orders):
    titles = [r.title_id for r in reviews.query(
        "SELECT title_id FROM stars WHERE average < 3 AND votes > 50")]      # about 200 titles

    return orders.query(
        "SELECT title_id, count(*) AS sold FROM lines "
        "WHERE title_id = ANY(%s) AND sold_on >= '2026-01-01' "
        "GROUP BY title_id",
        [titles])                                                            # not two million rows`
