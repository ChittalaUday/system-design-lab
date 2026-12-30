export const TS = `
const LIMIT = 1_000_000, KEEP = 400

// Runs once for each new post, off the queue. Safe to repeat: the same ID is stored once.
async function fanOut(post: Post) {
  const recent = 'posts:' + post.author
  await redis.multi()
    .zAdd(recent, { score: post.at, value: post.id })
    .zRemRangeByRank(recent, 0, -(KEEP + 1))               // keep only the newest
    .exec()
  if (await followerCount(post.author) > LIMIT) return     // readers will fetch this one
  for await (const readers of activeFollowers(post.author, 1000)) {
    await Promise.all(readers.map(r => redis.multi()
      .zAdd('feed:' + r, { score: post.at, value: post.id })
      .zRemRangeByRank('feed:' + r, 0, -(KEEP + 1))
      .exec()))
  }
}`
export const PY = `
import heapq
from itertools import islice

async def open_feed(reader: int, size: int = 20) -> list[Post]:
    big = await big_authors_followed_by(reader)          # usually none or one
    keys = [f"feed:{reader}"] + [f"posts:{a}" for a in big]
    async with r.pipeline(transaction=False) as p:
        for key in keys:
            p.zrange(key, 0, size - 1, desc=True, withscores=True)
        lists = await p.execute()
    newest = heapq.merge(*lists, key=lambda entry: entry[1], reverse=True)
    ids = [post_id for post_id, _ in islice(newest, size)]
    return [post for post in await load_posts(ids) if post]   # deleted posts drop out`
export const SQL = `
-- Whom do two members both follow? "Followed by people you know" starts here.
select a.author_id
from following a
join following b using (author_id)
where a.reader_id = 12
  and b.reader_id = 40;

-- The primary key (reader_id, author_id) finds each list at once,
-- so this costs about as much as the shorter of the two.`
