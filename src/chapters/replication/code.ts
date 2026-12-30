export const CONF = `
# postgresql.conf on the primary.
# "Saved" means: written to the log here and on any one of these two.
synchronous_standby_names = 'ANY 1 (leeds2, leeds3)'
synchronous_commit = on

# Rotterdam still follows along. It isn't on the list, so nobody waits for it.
# Set synchronous_commit = local for a session whose writes may be lost.`
export const TS = `
// Read your own writes, with node-postgres. Remember how far the log had got.
async function postReview(session: Session, text: string) {
  await primary.query('INSERT INTO reviews (reader_id, body) VALUES ($1, $2)', [session.reader, text])
  const { rows } = await primary.query('SELECT pg_current_wal_lsn()::text AS at')
  session.seen = rows[0].at                       // keep it in the session or a cookie
}

async function reviewsFor(session: Session) {
  const db = await caughtUp(session.seen) ? follower : primary
  return (await db.query('SELECT * FROM reviews WHERE reader_id = $1', [session.reader])).rows
}

async function caughtUp(at?: string) {
  if (!at) return true                            // this reader hasn't written anything
  const { rows } = await follower.query('SELECT pg_last_wal_replay_lsn() >= $1::pg_lsn AS ok', [at])
  return rows[0].ok
}`
