export const TS = `
import { createHash } from 'node:crypto'

const PIECES = 48                              // fixed for years; 48 divides by 2, 3, 4, 6, 8, 12
const BIG = new Map([['news-site', 4]])        // the few accounts that get more than one piece
const hash = (key: string) => createHash('md5').update(key).digest().readUInt32BE(0)

const partsOf = (reader: string) => BIG.get(reader) ?? 1
const piece = (reader: string, part = 0) => (hash(reader) + part) % PIECES

// Writing: any part will do, so spread the orders by their own number.
export const pieceForOrder = (reader: string, order: number) => piece(reader, order % partsOf(reader))

// Reading: ask every part, then put the answers together.
export async function ordersOf(reader: string) {
  const parts = Array.from({ length: partsOf(reader) }, (_, i) => piece(reader, i))
  const lists = await Promise.all(parts.map(p =>
    machineFor(p).query('SELECT * FROM orders WHERE piece = $1 AND reader = $2', [p, reader])))
  return lists.flat().sort((a, b) => b.placed_at - a.placed_at)
}`
export const SQL = `
-- Inside one PostgreSQL server, the same three cuts are built in.
CREATE TABLE orders_by_country (id bigint, country text, placed_at date)
  PARTITION BY LIST (country);
CREATE TABLE orders_uk PARTITION OF orders_by_country FOR VALUES IN ('UK');

CREATE TABLE orders_by_month (id bigint, country text, placed_at date)
  PARTITION BY RANGE (placed_at);
CREATE TABLE orders_2026_01 PARTITION OF orders_by_month
  FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');

CREATE TABLE orders_by_reader (id bigint, reader_id bigint, placed_at date)
  PARTITION BY HASH (reader_id);
CREATE TABLE orders_h0 PARTITION OF orders_by_reader
  FOR VALUES WITH (MODULUS 4, REMAINDER 0);

DROP TABLE orders_2026_01;   -- a whole month gone at once, with no slow DELETE`
export const PY = `
# The map from piece to machine is data. Moving a piece changes one line of it.
async def move(piece: int, old: Machine, new: Machine, routes: Routes) -> None:
    await routes.write_to(piece, [old, new])        # new orders go to both
    async for rows in old.read_in_batches(piece, 1000):
        await new.insert_if_newer(rows)             # never overwrite a later change
        await asyncio.sleep(0.05)                   # leave room for the readers
    if not await same(piece, old, new):
        await routes.write_to(piece, [old])         # give up; nobody has noticed
        raise RuntimeError(f"piece {piece} differs")
    await routes.read_from(piece, new)
    await routes.write_to(piece, [new])
    await old.drop(piece)                           # only now can't we turn back`
