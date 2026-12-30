export const TS = `
interface Sale { position: number; bookId: number; copies: number }

// Runs twice a second with everything sold since the last run.
async function addToChart(db: PoolClient, sales: Sale[]) {
  await db.query('BEGIN')
  try {
    // How far did we get? The lock stops two updaters working at once.
    const { rows } = await db.query("SELECT position FROM progress WHERE name = 'chart' FOR UPDATE")
    const fresh = sales.filter(s => s.position > Number(rows[0].position))   // skip repeats
    if (fresh.length) {
      const sold = new Map<number, number>()
      for (const s of fresh) sold.set(s.bookId, (sold.get(s.bookId) ?? 0) + s.copies)
      await db.query(
        \`INSERT INTO chart (book_id, sold)
         SELECT * FROM unnest($1::bigint[], $2::bigint[])
         ON CONFLICT (book_id) DO UPDATE SET sold = chart.sold + excluded.sold\`,
        [[...sold.keys()], [...sold.values()]])
      const upTo = Math.max(...fresh.map(s => s.position))
      await db.query("UPDATE progress SET position = $1, at = now() WHERE name = 'chart'", [upTo])
    }
    await db.query('COMMIT')
  } catch (err) {
    await db.query('ROLLBACK')
    throw err
  }
}`
export const SQL = `
-- Written by the updater, read by the chart page.
CREATE TABLE chart (
  book_id bigint PRIMARY KEY,
  sold    bigint NOT NULL
);
CREATE INDEX ON chart (sold DESC);

CREATE TABLE progress (
  name     text PRIMARY KEY,
  position bigint NOT NULL,
  at       timestamptz NOT NULL
);

-- The whole chart page, with its age.
SELECT book_id, sold FROM chart ORDER BY sold DESC LIMIT 20;
SELECT now() - at AS age FROM progress WHERE name = 'chart';`
export const VIEW = `
-- The simpler version: let PostgreSQL store the answer, and refresh it on a timer.
CREATE MATERIALIZED VIEW bestsellers AS
  SELECT book_id, sum(copies) AS sold
  FROM sale_lines
  GROUP BY book_id;

-- CONCURRENTLY needs a unique index. It lets people read during the refresh.
CREATE UNIQUE INDEX ON bestsellers (book_id);

-- Every ten minutes, from a scheduled job:
REFRESH MATERIALIZED VIEW CONCURRENTLY bestsellers;`
