export const TS = `
// node-postgres. pool.query borrows a connection and gives it back at once.
export async function buy(basket: Basket) {
  const { rows } = await pool.query(
    "INSERT INTO orders (total, status) VALUES ($1, 'waiting') RETURNING id",
    [basket.total],
  )
  const id = rows[0].id
  const paid = await cards.charge(id, basket.total)   // 1.5 s, holding nothing
  await pool.query('UPDATE orders SET status = $1 WHERE id = $2', [
    paid ? 'paid' : 'refused', id,
  ])
  return paid
}`
export const PY = `
# psycopg_pool. Leaving the "with" block gives the connection back.
def buy(basket):
    with pool.connection() as conn:
        id = conn.execute(
            "INSERT INTO orders (total, status) VALUES (%s, 'waiting') RETURNING id",
            (basket.total,),
        ).fetchone()[0]

    paid = cards.charge(id, basket.total)      # 1.5 s, holding nothing

    with pool.connection() as conn:
        conn.execute(
            "UPDATE orders SET status = %s WHERE id = %s",
            ("paid" if paid else "refused", id),
        )
    return paid`
export const GO = `
// database/sql. Scan and Exec each return the connection to the pool.
func Buy(ctx context.Context, b Basket) (bool, error) {
	var id int64
	err := db.QueryRowContext(ctx,
		"INSERT INTO orders (total, status) VALUES ($1, 'waiting') RETURNING id",
		b.Total).Scan(&id)
	if err != nil {
		return false, err
	}
	paid, err := cards.Charge(ctx, id, b.Total) // 1.5 s, holding nothing
	if err != nil {
		return false, err // the order stays 'waiting', to be checked later
	}
	status := "refused"
	if paid {
		status = "paid"
	}
	_, err = db.ExecContext(ctx, "UPDATE orders SET status = $1 WHERE id = $2", status, id)
	return paid, err
}`
