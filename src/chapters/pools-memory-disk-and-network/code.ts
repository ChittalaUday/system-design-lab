export const TS = `
import { Pool } from 'pg'

const pool = new Pool({
  max: 16,                        // arrivals per second × seconds held, and some room
  connectionTimeoutMillis: 3_000, // don't let a reader wait for ever
})

/** Measures the wait for a connection and the question separately. */
export async function ask(sql: string, values: unknown[] = []) {
  const asked = performance.now()
  const db = await pool.connect()
  const got = performance.now()
  try {
    return await db.query(sql, values)
  } finally {
    db.release()                  // always, or the pool leaks
    record('pool_wait_ms', got - asked)
    record('query_ms', performance.now() - got)
    record('pool_waiting', pool.waitingCount)
  }
}

// One question for all the prices, where there used to be one for each book.
const { rows } = await ask('select id, price from books where id = any($1)', [ids])`
export const SQL = `
-- What is every active question waiting for, right now?
-- Lock and LWLock: too many at once. IO: the disk. Nothing: it's computing.
select coalesce(wait_event_type, 'computing') as waiting_for,
       wait_event,
       count(*)
from pg_stat_activity
where state = 'active' and pid <> pg_backend_pid()
group by 1, 2
order by 3 desc;

-- How many blocks per 1,000 weren't in PostgreSQL's own memory?
-- These count from the last reset, so compare two readings a minute apart.
select round(1000.0 * blks_read / nullif(blks_hit + blks_read, 0), 1) as misses_per_1000
from pg_stat_database
where datname = current_database();`
export const SH = `
# Each core by itself. Look for one row that's full.
mpstat -P ALL 1 5

# Operations a second (r/s, w/s), the wait for each (r_await, w_await)
# and the queue (aqu-sz). MB/s alone won't show a full disk.
iostat -x 1 5

# How much of the time was somebody held up by the processor, memory or disk?
grep . /proc/pressure/cpu /proc/pressure/memory /proc/pressure/io

# The way to the database and back.
ping -c 20 db.internal`
