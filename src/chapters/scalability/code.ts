export const BEFORE = `
// The basket is in this process. No other server can see it,
// and it's gone when this one restarts.
const baskets = new Map<string, Record<string, number>>()

app.post('/basket/:book', (req, res) => {
  const basket = baskets.get(req.sessionID) ?? {}
  basket[req.params.book] = (basket[req.params.book] ?? 0) + 1
  baskets.set(req.sessionID, basket)
  res.json(basket)
})`
export const AFTER = `
// Any server can run this, for any reader, at any time.
app.post('/basket/:book', async (req, res) => {
  const key = 'basket:' + req.sessionID
  await redis.hincrby(key, req.params.book, 1)   // safe if two servers do it at once
  await redis.expire(key, 14 * 24 * 60 * 60)     // forgotten after two quiet weeks
  res.json(await redis.hgetall(key))
})`
export const PY = `
@app.post("/basket/<book>")
def add(book):
    key = f"basket:{session['id']}"
    with redis.pipeline() as p:                  # one trip, three commands
        p.hincrby(key, book, 1)
        p.expire(key, 14 * 24 * 60 * 60)
        p.hgetall(key)
        return p.execute()[2]`
