export const TS = `
type Event =
  | { type: 'Earned'; v: 1; books: number }     // the old format, still in the store
  | { type: 'Earned'; v: 2; points: number }
  | { type: 'Spent' | 'Returned'; v: 1; points: number }

const RULES = 7   // raise this whenever apply() changes

function apply(balance: number, e: Event): number {
  switch (e.type) {
    case 'Earned': return balance + (e.v === 1 ? e.books * 10 : e.points)
    case 'Spent':
    case 'Returned': return balance - e.points
  }
}

async function loadBalance(account: string): Promise<number> {
  // A snapshot made by older rules is ignored, not trusted.
  const snap = await store.lastSnapshot(account, RULES) ?? { version: 0, balance: 0 }
  const events = await store.eventsAfter(account, snap.version)
  return events.reduce(apply, snap.balance)
}`
export const PY = `
from functools import reduce

RULES = 7  # raise this whenever apply() changes

def apply(balance: int, e: dict) -> int:
    match e:
        case {"type": "Earned", "v": 1, "books": books}:  # the old format
            return balance + books * 10
        case {"type": "Earned", "points": points}:
            return balance + points
        case {"type": "Spent" | "Returned", "points": points}:
            return balance - points
        case _:
            raise ValueError(f"no rule for {e['type']}")

def load_balance(account: str) -> int:
    # A snapshot made by older rules is ignored, not trusted.
    snap = store.last_snapshot(account, RULES)
    version, balance = (snap.version, snap.balance) if snap else (0, 0)
    return reduce(apply, store.events_after(account, version), balance)`
export const SQL = `
CREATE TABLE events (
  account    text        NOT NULL,
  version    integer     NOT NULL,   -- 1, 2, 3 ... within one account
  type       text        NOT NULL,
  data       jsonb       NOT NULL,
  written_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account, version)
);

-- Two tabs spend the same points at once. Both read version 48 and both
-- try to write 49. The second insert fails, so that request starts again
-- from the new balance.
INSERT INTO events (account, version, type, data)
VALUES ('reader-88', 49, 'Spent', '{"v": 1, "points": 50}');

-- The application's own user can add events and nothing else.
REVOKE UPDATE, DELETE, TRUNCATE ON events FROM shop_app;`
