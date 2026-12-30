export const SQL = `
create table books  (id bigint primary key, title text not null, file text not null);
create table copies (id bigint primary key, book_id bigint not null references books);
create table loans (
  id          bigint generated always as identity primary key,
  copy_id     bigint not null references copies,
  member_id   bigint not null,
  due_at      timestamptz not null,
  returned_at timestamptz
);
-- The rule that matters: a copy has at most one loan that hasn't ended.
create unique index one_open_loan on loans (copy_id) where returned_at is null;

-- Borrow: take any free copy. No row back means somebody else got there first, or none is free.
insert into loans (copy_id, member_id, due_at)
select c.id, $1, now() + interval '21 days'
from copies c
where c.book_id = $2
  and not exists (select 1 from loans l where l.copy_id = c.id and l.returned_at is null)
limit 1
on conflict (copy_id) where returned_at is null do nothing
returning id, copy_id, due_at;`
export const TS = `
// POST /loans  { "bookId": 7 }
// BORROW is the insert from the SQL tab. The member comes from the login, never from the body.
app.post('/loans', async (req, res) => {
  const bookId = Number(req.body.bookId)
  if (!Number.isSafeInteger(bookId)) return res.status(400).json({ error: 'bookId must be a number' })

  // Losing a race for one copy doesn't mean every copy is out, so look again a few times.
  for (let i = 0; i < 3; i++) {
    const { rows } = await db.query(BORROW, [req.memberId, bookId])
    if (rows.length) return res.status(201).json(rows[0])
  }
  res.status(409).json({ error: 'Every copy is out' })
})`
export const PY = `
# The sum from the whiteboard. Change an answer and see which decision moves.
from math import ceil

visits, per_visit, peak, queries_each = 400_000, 30, 10, 3
books, mb = 2_000_000, 5
spare = 1.3

requests = visits * per_visit * peak / 86_400
queries = requests * queries_each

print(f"{requests:,.0f} requests a second -> {ceil(requests * spare / 500)} servers")   # 1,389 -> 4
print(f"{queries:,.0f} queries a second, {queries * spare:,.0f} with spare")            # 4,167, 5,417
print(f"{books * mb / 1_000_000:,.0f} TB of files")                                     # 10
print(f"the copied database is full at {12_000 / (queries * spare):.1f}x today")        # 2.2x`
