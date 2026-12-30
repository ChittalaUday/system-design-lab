export const TS = `
// Publish: the order number is the key, so one order stays in one line.
await producer.send({
  topic: 'orders',
  messages: [{ key: order.id, value: JSON.stringify({ id: randomUUID(), type: 'order.paid', order }) }],
})

// Handle: the event number and the change are saved together, or not at all.
async function onPaid(db: PoolClient, event: OrderPaid) {
  await db.query('BEGIN')
  try {
    const first = await db.query(
      'INSERT INTO handled (event_id) VALUES ($1) ON CONFLICT DO NOTHING', [event.id])
    if (first.rowCount === 1)
      await db.query('UPDATE readers SET points = points + 10 WHERE id = $1', [event.order.readerId])
    await db.query('COMMIT')
  } catch (err) {
    await db.query('ROLLBACK')
    throw err   // not ticked off, so it will come again
  }
}`
export const PY = `
def on_paid(conn: psycopg.Connection, event: dict) -> None:
    # Both statements commit together. If either fails, neither happened
    # and the event is not ticked off, so it will come again.
    with conn.transaction():
        first = conn.execute(
            "INSERT INTO handled (event_id) VALUES (%s) ON CONFLICT DO NOTHING",
            (event["id"],),
        )
        if first.rowcount == 1:
            conn.execute(
                "UPDATE readers SET points = points + 10 WHERE id = %s",
                (event["order"]["reader_id"],),
            )`
export const GO = `
func onPaid(ctx context.Context, db *sql.DB, e OrderPaid) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() // does nothing after a commit

	res, err := tx.ExecContext(ctx,
		"INSERT INTO handled (event_id) VALUES ($1) ON CONFLICT DO NOTHING", e.ID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return err // seen before: nothing to do
	}
	if _, err := tx.ExecContext(ctx,
		"UPDATE readers SET points = points + 10 WHERE id = $1", e.ReaderID); err != nil {
		return err
	}
	return tx.Commit()
}`
