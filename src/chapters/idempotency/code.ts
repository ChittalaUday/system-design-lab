export const SQL = `
CREATE TABLE payments (
  key          text PRIMARY KEY,               -- the rule that makes claims safe
  request_hash text NOT NULL,
  state        text NOT NULL DEFAULT 'working',
  answer       jsonb,
  claimed_at   timestamptz NOT NULL DEFAULT now()
);

-- Claim. One row back means it's ours. None means somebody has it.
-- A claim left behind by a crash can be taken over after a minute.
INSERT INTO payments (key, request_hash) VALUES ($1, $2)
ON CONFLICT (key) DO UPDATE SET claimed_at = now()
  WHERE payments.state = 'working'
    AND payments.request_hash = excluded.request_hash
    AND payments.claimed_at < now() - interval '1 minute'
RETURNING key;`
export const TS = `
app.post('/payments', async (req, res) => {
  const sent = req.get('Idempotency-Key')
  if (!sent) return res.status(400).send('Idempotency-Key is required')
  const key = req.account.id + ':' + sent        // one reader can't use another's key
  const hash = sha256(JSON.stringify(req.body))

  const claim = await db.query(CLAIM, [key, hash])
  if (claim.rowCount === 0) {
    const { rows: [row] } = await db.query(
      'SELECT request_hash, state, answer FROM payments WHERE key = $1', [key])
    if (row.request_hash !== hash) return res.status(422).send('Key used for another payment')
    if (row.state === 'working') return res.status(409).send('Still working on it')
    return res.json(row.answer)
  }

  // The same key again, so a crash after this line can't charge twice.
  const charge = await card.charge(req.body, { idempotencyKey: key })
  const answer = { paid: true, charge: charge.id }
  await transaction(db, async tx => {
    await tx.query('INSERT INTO parcels (order_id) VALUES ($1)', [req.body.orderId])
    await tx.query("UPDATE payments SET state = 'done', answer = $2 WHERE key = $1", [key, answer])
  })
  res.json(answer)
})`
export const APP = `
// In the app. The key belongs to the basket, so it's made once and saved.
basket.payKey ??= crypto.randomUUID()
await saveBasket(basket)

async function pay(basket: Basket): Promise<Answer> {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch('/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': basket.payKey },
        body: JSON.stringify(basket.order),
        signal: AbortSignal.timeout(10_000),
      })
      if (res.ok) return await res.json()
      if (res.status < 500 && res.status !== 409) throw new Refused(res.status)
    } catch (err) {
      if (err instanceof Refused) throw err      // asking again won't help
    }
    await sleep(2000 * 2 ** attempt * (0.5 + Math.random() / 2))
  }
  throw new Error('No answer yet. The order is safe to try again.')
}`
