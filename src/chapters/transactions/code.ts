export const SQL = `
-- 1. Let the write do the check. One statement, safe at read committed.
UPDATE stock SET signed_left = signed_left - 1
 WHERE book_id = 12 AND signed_left > 0;      -- 0 rows changed? It's gone.

-- 2. Or lock the row when you read it, if you must think in between.
BEGIN;
SELECT signed_left FROM stock WHERE book_id = 12 FOR UPDATE;
-- ... decide ...
UPDATE stock SET signed_left = 0 WHERE book_id = 12;
COMMIT;

-- 3. Or let the database compare everything, and be ready to run it again.
BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT count(*) FROM shift WHERE day = '2026-02-14' AND on_duty;
UPDATE shift SET on_duty = false WHERE day = '2026-02-14' AND packer_id = 3;
COMMIT;                                       -- may fail with SQLSTATE 40001`
export const TS = `
// Any transaction can be cancelled: 40001 is a serialization failure, 40P01 a deadlock.
const AGAIN = new Set(['40001', '40P01'])

async function inTransaction<T>(pool: Pool, work: (db: PoolClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const db = await pool.connect()
    try {
      await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE')
      const result = await work(db)          // must only touch the database
      await db.query('COMMIT')
      return result
    } catch (e) {
      await db.query('ROLLBACK').catch(() => {})
      if (!AGAIN.has((e as { code?: string }).code ?? '') || attempt === 5) throw e
    } finally { db.release() }
    await new Promise(ok => setTimeout(ok, Math.random() * 20 * 2 ** attempt))
  }
}`
export const GO = `
// Optimistic: no lock while the editor types. The version must still match on saving.
func SaveBlurb(ctx context.Context, db *sql.DB, id int64, version int, text string) error {
	res, err := db.ExecContext(ctx,
		"UPDATE books SET blurb = $1, version = version + 1 WHERE id = $2 AND version = $3",
		text, id, version)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrChangedMeanwhile // show both texts and let a person choose
	}
	return nil
}`
