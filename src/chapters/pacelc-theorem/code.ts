export const TS = `
type Versioned = { version: number; value: string }

// Send to every copy. Answer when enough have replied, and don't wait for the rest.
function firstReplies<T>(calls: Promise<T>[], need: number): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const got: T[] = []
    let failed = 0
    for (const call of calls) call.then(
      reply => { got.push(reply); if (got.length === need) resolve([...got]) },
      () => { if (++failed > calls.length - need) reject(new Error('not enough copies answered')) },
    )
  })
}

async function read(copies: Copy[], key: string, r: number, w: number): Promise<Versioned> {
  const replies = await firstReplies(copies.map(c => c.get(key)), r)
  const newest = replies.reduce((a, b) => (b.version > a.version ? b : a))
  // The copies disagree. Pass the newest value on before anyone sees it.
  // Each copy keeps whichever version is higher. r and w are both a majority.
  if (replies.some(x => x.version < newest.version))
    await firstReplies(copies.map(c => c.put(key, newest)), w)
  return newest
}`
export const CQL = `
-- Cassandra, in cqlsh. Two data centres, chosen when the keyspace is made.
CREATE KEYSPACE shop WITH replication =
  {'class': 'NetworkTopologyStrategy', 'leeds': 2, 'rotterdam': 1};

CONSISTENCY QUORUM;          -- 2 of the 3 copies, anywhere
SELECT copies FROM shop.stock WHERE book = 'salt-orchard';

CONSISTENCY LOCAL_ONE;       -- one nearby copy; may be old
SELECT stars FROM shop.reviews WHERE book = 'salt-orchard';

-- Read and write in one step. Slower, and the only safe way to take the last copy.
UPDATE shop.stock SET copies = 0 WHERE book = 'salt-orchard' IF copies = 1;`
export const PG = `
# postgresql.conf on the main server: one leader, two followers
synchronous_standby_names = 'ANY 1 (leeds2, rotterdam1)'   # wait for either one
synchronous_commit = on        # wait until it has the log on disk

# For a single transaction that can afford to be lost:
#   SET LOCAL synchronous_commit = off;
# For one whose effect must be visible on the follower at once:
#   SET LOCAL synchronous_commit = remote_apply;`
