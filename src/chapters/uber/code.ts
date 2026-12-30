export const SQL = `
-- Claim van 12 for trip 7. The check and the change are one step.
update vans
   set trip_id = 7, claimed_until = now() + interval '20 seconds'
 where id = 12 and claimed_until < now()
returning id;
-- One row back: the van is yours. No rows: somebody was faster.

-- The driver says yes. This fails if the claim has already run out.
update vans
   set claimed_until = 'infinity'
 where id = 12 and trip_id = 7 and claimed_until > now()
returning id;`
export const TS = `
import type { Pool } from 'pg'

const CLAIM = \`update vans
     set trip_id = $1, claimed_until = now() + interval '20 seconds'
   where id = $2 and claimed_until < now()\`

// Try the nearest van first. Losing one is normal: move on to the next.
async function claimVan(db: Pool, trip: number, nearest: number[]) {
  for (const van of nearest) {
    const { rowCount } = await db.query(CLAIM, [trip, van])
    if (rowCount === 1) return van
  }
  return null                       // none left: wait for the next batch
}`
export const PY = `
from collections import defaultdict

SIDE = 2  # km

class Positions:
    def __init__(self):
        self.vans, self.cells = {}, defaultdict(set)

    def move(self, van, x, y, at):
        old = self.vans.get(van)
        if old and old[2] >= at:
            return                      # a late report: ignore it
        if old:
            self.cells[self.cell(old[0], old[1])].discard(van)
        self.vans[van] = (x, y, at)
        self.cells[self.cell(x, y)].add(van)

    def cell(self, x, y):
        return int(x // SIDE), int(y // SIDE)

    def near(self, x, y, want=3, rings=6):
        cx, cy = self.cell(x, y)
        found = []
        for r in range(1, rings + 1):   # start with 9 cells, then widen
            found = [v for i in range(cx - r, cx + r + 1)
                       for j in range(cy - r, cy + r + 1)
                       for v in self.cells.get((i, j), ())]
            if len(found) >= want:
                break
        return found`
