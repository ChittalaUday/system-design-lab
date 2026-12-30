export const PY = `
BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz"      # no a, i, l or o

def geohash(lat: float, lon: float, letters: int = 5) -> str:
    south, north, west, east = -90.0, 90.0, -180.0, 180.0
    bits = 0
    for i in range(letters * 5):
        if i % 2 == 0:                            # longitude goes first
            mid = (west + east) / 2
            bit = lon >= mid
            west, east = (mid, east) if bit else (west, mid)
        else:
            mid = (south + north) / 2
            bit = lat >= mid
            south, north = (mid, north) if bit else (south, mid)
        bits = bits << 1 | bit
    return "".join(BASE32[bits >> 5 * k & 31] for k in reversed(range(letters)))

geohash(51.508, -0.128)   # 'gcpvj'`
export const SQL = `
-- One ordinary index serves the search. :cells holds nine names:
-- the reader's cell and its neighbours, worked out by the app.
CREATE INDEX shops_cell ON shops (cell);      -- cell = first 5 letters

SELECT id, name, lat, lon
FROM shops
WHERE cell = ANY (:cells);
-- The app then measures the real distance to each row and sorts.`
export const TS = `
interface Shop { x: number; y: number }
interface Box { x: number; y: number; size: number; shops: Shop[]; kids?: Box[] }

// Cut a box in four when it holds too many. The depth limit stops
// endless cutting when many shops share one address.
function build(x: number, y: number, size: number, shops: Shop[], depth = 0): Box {
  if (shops.length <= 20 || depth === 16) return { x, y, size, shops }
  const half = size / 2
  const kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) =>
    build(x + i * half, y + j * half, half, shops.filter(s =>
      Number(s.x >= x + half) === i && Number(s.y >= y + half) === j), depth + 1))
  return { x, y, size, shops: [], kids }
}`
