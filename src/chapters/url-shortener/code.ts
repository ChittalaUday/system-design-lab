export const TS = `
type Link = { address: string; expires: number; removed: boolean }
const copies = new Map<string, { link: Link | null; until: number }>()

async function find(key: string): Promise<Link | null> {
  const copy = copies.get(key)
  if (copy && copy.until > Date.now()) return copy.link
  const link = await lookUp(key)                       // the cache, then the shard
  copies.delete(key)
  copies.set(key, { link, until: Date.now() + 5_000 }) // a takedown takes up to 5 s
  if (copies.size > 1_000) copies.delete(copies.keys().next().value!) // the oldest
  return link
}

export async function open(req: Request): Promise<Response> {
  const key = new URL(req.url).pathname.slice(1)
  const link = /^[0-9A-Za-z]{1,30}$/.test(key) ? await find(key) : null
  if (!link) return new Response('No such link', { status: 404 })
  if (link.removed || link.expires < Date.now()) return new Response('Gone', { status: 410 })
  clicks.push({ key, at: Date.now() })                 // a queue; counted later
  return new Response(null, {
    status: 302, headers: { Location: link.address, 'Cache-Control': 'no-store' },
  })
}`
export const SQL = `
CREATE TABLE links (
  key        text PRIMARY KEY,          -- the database refuses a second one
  address    text NOT NULL,
  owner      bigint NOT NULL,           -- found from the API key
  expires_at timestamptz NOT NULL,
  removed_at timestamptz
);
CREATE TABLE unused_keys (key text PRIMARY KEY);  -- filled ahead of time

-- A server takes 1,000 keys at once. Rows another server is taking are skipped.
WITH batch AS (
  SELECT key FROM unused_keys LIMIT 1000 FOR UPDATE SKIP LOCKED
)
DELETE FROM unused_keys u USING batch b WHERE u.key = b.key
RETURNING u.key;`
export const GO = `
const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

// Without a key service: make a random key, and let the table say if it's taken.
func create(ctx context.Context, db *sql.DB, address string, owner int64, until time.Time) (string, error) {
	for range 5 {
		b := make([]byte, 7)
		for i := range b {
			n, err := rand.Int(rand.Reader, big.NewInt(62)) // crypto/rand: can't be guessed
			if err != nil {
				return "", err
			}
			b[i] = alphabet[n.Int64()]
		}
		res, err := db.ExecContext(ctx, \`INSERT INTO links (key, address, owner, expires_at)
			VALUES ($1, $2, $3, $4) ON CONFLICT (key) DO NOTHING\`, string(b), address, owner, until)
		if err != nil {
			return "", err
		}
		if n, _ := res.RowsAffected(); n == 1 {
			return string(b), nil
		}
	}
	return "", errors.New("no free key in 5 tries")
}`
