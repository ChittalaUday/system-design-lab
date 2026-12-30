// A tiny transactional database for two transactions, following two real rule books.
// PostgreSQL: versions for reads. READ UNCOMMITTED is READ COMMITTED. REPEATABLE READ is snapshot isolation, and changing a row that
//   somebody else has changed since the snapshot is an error. SERIALIZABLE adds a check for reads and writes that cross.
// MySQL (InnoDB): READ UNCOMMITTED really shows unfinished work. REPEATABLE READ gives plain reads a snapshot, but writes and FOR UPDATE
//   work on the newest row. SERIALIZABLE makes plain reads take shared locks.
// The PostgreSQL side was compared with PostgreSQL 18.3 itself: every order of every pair in lab.ts, at three levels, gave the same counts.
// The MySQL side follows its documented rules and the published Hermitage results; it was not run against MySQL.
export type Db = 'pg' | 'mysql'
export type Level = 'ru' | 'rc' | 'rr' | 'ser'
type V = number | string
export interface Tx { id: number; pc: number; tries: number; v: Record<string, V>; snap: number; reads: string[]; dirty: Record<string, V>; x: string[]; sh: string[]; end: '' | 'done' | 'undone' | 'cancelled'; wait: boolean; at: number; waited: boolean; cancels: number; says: string }
/** What a step reports back: text for the reader, or that it has to wait, or that the database cancelled the transaction. */
export type Out = { t: string } | { wait: true } | { cancel: string }
export interface Tools { read: (k: string) => V | Out; scan: (p: string) => V[] | Out; hold: (k: string) => V | Out; write: (k: string, f: (now: V) => V | undefined) => { t: string } | Out; commit: () => Out; undo: () => Out }
/** `if` leaves a step out, as the program would. */
export interface Step { sql: string; if?: (v: Tx['v']) => boolean; run: (db: Tools, v: Tx['v']) => Out }
export interface Event { who: number; sql: string; out: string; tone: 'plain' | 'ok' | 'warn' | 'bad' }
export interface Result { tx: Tx[]; rows: Record<string, V>; events: Event[]; results: string[][] }
export const isOut = (r: unknown): r is Out => typeof r === 'object' && r !== null && !Array.isArray(r)

export function play(programs: Step[][], start: Record<string, V>, db: Db, level: Level, moves: string, retry: boolean, finish = false): Result {
  const log: Record<string, { v: V; at: number }[]> = {}
  for (const k of Object.keys(start)) log[k] = [{ v: start[k], at: 0 }]
  let clock = 0
  const blank = (id: number, tries = 1): Tx => ({ id, pc: 0, tries, v: {}, snap: -1, reads: [], dirty: {}, x: [], sh: [], end: '', wait: false, at: -1, waited: false, cancels: 0, says: '' })
  const tx = programs.map((_, i) => blank(i)), events: Event[] = [], results: string[][] = programs.map(() => [])
  const ended: { snap: number; at: number; id: number; reads: string[]; wrote: string[] }[] = []
  /** `end/` stands for every row under that name, as a WHERE clause does. */
  const newest = (k: string) => log[k]?.at(-1), covers = (a: string, b: string) => a === b || (a.endsWith('/') && b.startsWith(a)) || (b.endsWith('/') && a.startsWith(b))

  function tools(t: Tx): Tools {
    const other = tx[1 - t.id], snapshot = level === 'rr' || level === 'ser'
    const see = (k: string): V | undefined => {
      if (k in t.dirty) return t.dirty[k]
      if (db === 'mysql' && level === 'ru' && k in other.dirty) return other.dirty[k]
      if (!snapshot || (db === 'mysql' && level === 'ser')) return newest(k)?.v
      if (t.snap < 0) t.snap = clock
      return log[k]?.filter(r => r.at <= t.snap).at(-1)?.v
    }
    const begin = () => { if (snapshot && db === 'pg' && t.snap < 0) t.snap = clock }
    /** MySQL's strictest level: a plain read holds a shared lock until the end. */
    const share = (k: string) => { if (db !== 'mysql' || level !== 'ser') return true; if (other.x.some(x => covers(k, x))) return false; if (!t.sh.includes(k)) t.sh.push(k); return true }
    const take = (k: string): Out | null => {
      begin()
      if (other.x.includes(k) || other.sh.some(x => covers(x, k))) return { wait: true }
      if (!t.x.includes(k)) t.x.push(k)
      const r = newest(k)
      if (db === 'pg' && snapshot && r && r.at > t.snap) return { cancel: 'row changed since my snapshot' }
      return null
    }
    const end = (how: Tx['end']) => { t.end = how; t.x = []; t.sh = []; t.dirty = {} }
    return {
      read: k => { if (!share(k)) return { wait: true }; begin(); t.reads.push(k); return see(k)! },
      scan: p => { if (!share(p)) return { wait: true }; begin(); t.reads.push(p); return [...new Set([...Object.keys(log), ...tx.flatMap(x => Object.keys(x.dirty))])].filter(k => k.startsWith(p)).map(see).filter(v => v !== undefined) as V[] },
      hold: k => take(k) ?? (k in t.dirty ? t.dirty[k] : newest(k)!.v),
      write: (k, f) => { const w = take(k); if (w) return w; const now = k in t.dirty ? t.dirty[k] : newest(k)?.v ?? 0, v = f(now); if (v === undefined) return { t: '0 rows' }; t.dirty[k] = v; return { t: 'ok' } },
      commit: () => {
        const wrote = Object.keys(t.dirty)
        if (db === 'pg' && level === 'ser' && ended.some(o => o.id !== t.id && o.at > t.snap && t.reads.some(r => o.wrote.some(w => covers(r, w))) && o.reads.some(r => wrote.some(w => covers(r, w))))) return { cancel: 'reads and writes crossed' }
        clock++; for (const k of wrote) (log[k] ??= []).push({ v: t.dirty[k], at: clock })
        ended.push({ id: t.id, snap: t.snap, at: clock, reads: t.reads, wrote }); end('done'); return { t: 'committed' }
      },
      undo: () => { end('undone'); return { t: 'undone' } },
    }
  }
  const skip = (t: Tx) => { while (!t.end && programs[t.id][t.pc]?.if && !programs[t.id][t.pc].if!(t.v)) results[t.id][t.pc++] = 'skipped' }
  function go(t: Tx, woken = false): void {
    if (t.end || (t.wait && !woken)) return
    const s = programs[t.id][t.pc], at = events.length, out = s.run(tools(t), t.v)
    if ('wait' in out) {
      if (t.wait) return
      if (tx[1 - t.id].wait) { t.wait = false; return cancel(t, s, 'deadlock') } // each waits for the other
      t.wait = t.waited = true; t.at = at; results[t.id][t.pc] = 'waiting…'; events.push({ who: t.id, sql: s.sql, out: 'has to wait', tone: 'warn' }); return
    }
    t.wait = false
    if ('cancel' in out) return cancel(t, s, out.cancel)
    const ending = t.end as Tx['end'] // the step may have ended it
    results[t.id][t.pc++] = out.t; events.push({ who: t.id, sql: s.sql, out: out.t, tone: ending === 'done' ? 'ok' : ending === 'undone' ? 'warn' : 'plain' })
    skip(t); wake(t)
  }
  function cancel(t: Tx, s: Step, why: string) {
    events.push({ who: t.id, sql: s.sql, out: `cancelled: ${why}`, tone: 'bad' })
    const again = retry && t.tries < 4, n = t.cancels + 1
    if (again) { Object.assign(t, blank(t.id, t.tries + 1), { cancels: n, waited: t.waited }); results[t.id] = [] } else { results[t.id][t.pc] = 'cancelled'; Object.assign(t, { end: 'cancelled', x: [], sh: [], dirty: {}, wait: false, cancels: n }) }
    const o = tx[1 - t.id]; if (o.wait) go(o, true)
  }
  function wake(t: Tx) { const o = tx[1 - t.id]; if (t.end && o.wait) go(o, true) }
  for (const m of moves) go(tx[m === 'a' ? 0 : 1])
  if (finish) for (let i = 0; i < 80 && tx.some(t => !t.end); i++) { const t = tx.find(t => !t.end && !t.wait); if (!t) break; go(t) }
  return { tx, events, results, rows: Object.fromEntries(Object.keys(log).map(k => [k, newest(k)!.v])) }
}
/** Every way to shuffle n steps of A among m steps of B. */
export function orders(n: number, m: number): string[] { return n && m ? [...orders(n - 1, m).map(o => 'a' + o), ...orders(n, m - 1).map(o => 'b' + o)] : ['a'.repeat(n) + 'b'.repeat(m)] }
