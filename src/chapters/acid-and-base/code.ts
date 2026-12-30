export const SQL = `
BEGIN;
-- Lock this card's row. A second payment waits here.
SELECT pence_left FROM gift_cards WHERE id = 41 FOR UPDATE;

UPDATE gift_cards SET pence_left = pence_left - 1499 WHERE id = 41;
INSERT INTO orders (card_id, book, pence) VALUES (41, 'The Salt Orchard', 1499);
COMMIT;   -- both changes, or neither

-- The rule itself, kept by the database from now on:
ALTER TABLE gift_cards ADD CHECK (pence_left >= 0);`
export const TS = `
// node-postgres. One client for the whole transaction, not the pool.
async function payByCard(cardId: number, book: string, pence: number) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const { rows } = await db.query('SELECT pence_left FROM gift_cards WHERE id = $1 FOR UPDATE', [cardId])
    if (!rows[0] || rows[0].pence_left < pence) { await db.query('ROLLBACK'); return 'not enough left' }
    await db.query('UPDATE gift_cards SET pence_left = pence_left - $2 WHERE id = $1', [cardId, pence])
    await db.query('INSERT INTO orders (card_id, book, pence) VALUES ($1, $2, $3)', [cardId, book, pence])
    await db.query('COMMIT')
    return 'paid'                      // only now
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    throw e
  } finally { db.release() }
}`
export const GO = `
// The other kind of promise: "readers now", counted in memory and reported in bulk.
var pending atomic.Int64

func arrive() { pending.Add(1) }
func leave()  { pending.Add(-1) }

func report(ctx context.Context, db *sql.DB) {
	for range time.Tick(100 * time.Millisecond) {
		n := pending.Swap(0)
		if n == 0 {
			continue
		}
		_, err := db.ExecContext(ctx, "UPDATE counters SET n = n + $1 WHERE name = 'readers'", n)
		if err != nil {
			pending.Add(n) // try again next time; a lost reply would count twice
		}
	}
}`
