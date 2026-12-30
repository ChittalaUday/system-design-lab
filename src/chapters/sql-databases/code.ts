export const SQL = `
-- Two queries, whatever the number of orders.
SELECT id, placed_at, total FROM orders
WHERE reader_id = 7 ORDER BY placed_at DESC LIMIT 100;

SELECT l.order_id, b.title, l.copies
FROM lines l JOIN books b ON b.id = l.book_id
WHERE l.order_id = ANY ($1);           -- all 100 ids at once

-- The panel: do the sum once, let everyone read it.
CREATE MATERIALIZED VIEW bestsellers AS
SELECT book_id, sum(copies) AS sold
FROM lines JOIN orders ON orders.id = lines.order_id
WHERE placed_at > now() - interval '7 days'
GROUP BY book_id;

CREATE UNIQUE INDEX ON bestsellers (book_id);
REFRESH MATERIALIZED VIEW CONCURRENTLY bestsellers;  -- on a timer`
export const TS = `
// node-postgres
async function myOrders(readerId: number) {
  const { rows: orders } = await pool.query(
    'SELECT id, placed_at, total FROM orders WHERE reader_id = $1 ORDER BY placed_at DESC LIMIT 100',
    [readerId])

  // Not this: for (const o of orders) await pool.query('… WHERE order_id = $1', [o.id])
  const { rows: lines } = await pool.query(
    'SELECT order_id, book_id, copies FROM lines WHERE order_id = ANY($1)',
    [orders.map(o => o.id)])

  const byOrder = Map.groupBy(lines, l => l.order_id)
  return orders.map(o => ({ ...o, lines: byOrder.get(o.id) ?? [] }))
}`
export const PY = `
# SQLAlchemy. Without the option, reading order.lines sends one query for each order.
from sqlalchemy import select
from sqlalchemy.orm import selectinload

def my_orders(session, reader_id: int):
    query = (
        select(Order)
        .where(Order.reader_id == reader_id)
        .options(selectinload(Order.lines))   # one more query, for all of them
        .order_by(Order.placed_at.desc())
        .limit(100)
    )
    return session.scalars(query).all()`
