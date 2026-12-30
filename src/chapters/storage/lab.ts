import { num, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, SLink, SNode, Tone } from '../../scene/types.ts'

// The array holds real bytes: one letter per block, six rows. P is the XOR of a row; Q is the second RAID 6 check, a sum in
// GF(2^8). Whatever can be read back is worked out from the blocks that are left. Each disk is a 12 TB hard disk: 150 small
// operations and 150 MB a second, £20 a month. Copying 12 TB takes 22 hours, so a row stands for 3.7. A real controller may
// give up on the whole array when a row can't be rebuilt; here you see which rows are lost.
// Stores: round figures close to cloud list prices, per GB a month. HDFS keeps three copies on machines you run.
const ROWS = 6, TB = 12, IOPS = 150, HOURS = 22 / ROWS, TODAY = 6
const TEXT = 'FOG TO LEEDS. RIVERS TO YORK. SALT TO HULL. OK. '
type Level = '0' | '1' | '5' | '6' | '10'
type Store = 'block' | 'file' | 'object' | 'hdfs'
type C = { look: string; level: string; disks: number; backup: boolean; covers: string; db: string; papers: string; logs: string }
interface S { key: string; data: number[]; cells: (number | null)[]; dead: boolean[]; made: boolean[]; hours: number; failed: number; early: boolean; wiped: boolean; restored: boolean }

// ---- The array
interface Role { k: 'd' | 'P' | 'Q'; i: number }
const lv = (c: C) => c.level as Level
const wide = (l: Level, n: number) => ({ '0': n, '1': 1, '5': n - 1, '6': n - 2, '10': n / 2 })[l]
/** What the block at this row and disk is for. The checks move along one disk each row, so no disk does all the checking. */
function role(l: Level, n: number, r: number, d: number): Role {
  const w = wide(l, n)
  if (l === '0') return { k: 'd', i: d }
  if (l === '1') return { k: 'd', i: 0 }
  if (l === '10') return { k: 'd', i: d >> 1 }
  const p = n - 1 - (r % n), q = l === '6' ? (p + 1) % n : -1
  if (d === p) return { k: 'P', i: 0 }
  if (d === q) return { k: 'Q', i: 0 }
  let i = 0; for (let x = 0; x < d; x++) if (x !== p && x !== q) i++
  return { k: 'd', i: Math.min(i, w - 1) }
}
const dbl = (x: number) => ((x << 1) ^ (x & 128 ? 0x11d : 0)) & 255
const times = (x: number, i: number) => { for (let k = 0; k < i; k++) x = dbl(x); return x }
const checks = (row: number[]) => ({ P: row.reduce((a, b) => a ^ b, 0), Q: row.reduce((a, b, i) => a ^ times(b, i), 0) })
const block = (row: number[], o: Role) => (o.k === 'd' ? row[o.i] : checks(row)[o.k])
/** The letters of one row, worked out from whichever blocks can still be read. A letter that can't be found is null. */
function solve(l: Level, n: number, r: number, have: (number | null)[]): (number | null)[] {
  const row: (number | null)[] = Array(wide(l, n)).fill(null); let P: number | null = null, Q: number | null = null
  have.forEach((v, d) => { if (v === null) return; const o = role(l, n, r, d); if (o.k === 'd') row[o.i] = v; else if (o.k === 'P') P = v; else Q = v })
  const gone = row.flatMap((v, i) => (v === null ? [i] : [])), ok = (t: number[]) => { const k = checks(t); return (P === null || k.P === P) && (Q === null || k.Q === Q) }
  const known = (P !== null ? 1 : 0) + (Q !== null ? 1 : 0)
  if (!gone.length || gone.length > known || gone.length > 2) return row
  const t = row.map(v => v ?? 0)
  for (let x = 0; x < 256; x++) { t[gone[0]] = x; if (gone.length === 2) { t[gone[1]] = 0; t[gone[1]] = checks(t).P ^ P! } if (ok(t)) return [...t] }
  return row
}
const slice = (s: S, r: number, n: number) => s.cells.slice(r * n, r * n + n)
const fill = (c: C, data: number[], s: S) => { const n = c.disks, l = lv(c), w = wide(l, n); for (let r = 0; r < ROWS; r++) for (let d = 0; d < n; d++) if (!s.dead[d]) s.cells[r * n + d] = block(data.slice(r * w, r * w + w), role(l, n, r, d)); s.data = data }
function fresh(c: C): S {
  const n = c.disks, s: S = { key: c.level + '/' + n, data: [], cells: Array(ROWS * n).fill(null), dead: Array(n).fill(false), made: Array(ROWS * n).fill(false), hours: 0, failed: 0, early: false, wiped: false, restored: false }
  fill(c, Array.from({ length: ROWS * wide(lv(c), n) }, (_, i) => TEXT.charCodeAt(i)), s); return s
}
/** A new level or disk count means a new array. */
const now = (s: S, c: C) => (s.key === c.level + '/' + c.disks ? s : fresh(c))
const readBack = (s: S, c: C) => Array.from({ length: ROWS }, (_, r) => solve(lv(c), c.disks, r, slice(s, r, c.disks))).flat()
const lost = (s0: S, c: C) => { const s = now(s0, c); return readBack(s, c).filter(v => v === null).length }
// What the reader has lost for any reason: unreadable, deleted (45, a dash) or newer than the backup (95, an underscore).
const gone = (s0: S, c: C) => readBack(now(s0, c), c).filter(v => v === null || v === 45 || v === 95).length
const missing = (s0: S, c: C) => { const s = now(s0, c); return s.cells.filter(v => v === null).length }
const fail = (s: S, c: C, d: number) => { s.early ||= s.failed > 0 && missing(s, c) > 0; s.dead[d] = true; s.failed++; for (let r = 0; r < ROWS; r++) { s.cells[r * c.disks + d] = null; s.made[r * c.disks + d] = false } }
const swap = (s: S) => { s.dead = s.dead.map(() => false) }
/** Works out the first row that has a gap on a working disk, and writes the answer. */
function rebuild(s: S, c: C) {
  const n = c.disks, l = lv(c)
  for (let r = 0; r < ROWS; r++) {
    const row = slice(s, r, n), gaps = row.flatMap((v, d) => (v === null && !s.dead[d] ? [d] : [])), got = solve(l, n, r, row)
    if (!gaps.length) continue
    const can = gaps.filter(d => { const o = role(l, n, r, d); return o.k === 'd' ? got[o.i] !== null : got.every(v => v !== null) })
    if (!can.length) continue
    for (const d of can) { s.cells[r * n + d] = block(got.map(v => v ?? 0), role(l, n, r, d)); s.made[r * n + d] = true }
    s.hours += HOURS; return true
  }
  return false
}
const canRebuild = (s0: S, c: C) => { const s = structuredClone(now(s0, c)); return !s.dead.some(Boolean) && missing(s, c) > 0 && rebuild(s, c) }
const usable = (c: C) => wide(lv(c), c.disks) * TB
const writes = (c: C) => Math.round((c.disks * IOPS) / { '0': 1, '1': c.disks, '5': 4, '6': 6, '10': 2 }[lv(c)])

// ---- Where things live
const STORES: Record<Store, { name: string; kind: SNode['kind']; price: number; ms: number; shared: boolean; edit: boolean; web: boolean; mbs: number; max: number }> = {
  block: { name: 'Block volume', kind: 'disk', price: 0.07, ms: 1, shared: false, edit: true, web: false, mbs: 250, max: 16000 },
  object: { name: 'Object store', kind: 'cloud', price: 0.02, ms: 60, shared: true, edit: false, web: true, mbs: 5000, max: 1e9 },
  file: { name: 'Shared folder', kind: 'box', price: 0.25, ms: 4, shared: true, edit: true, web: false, mbs: 500, max: 1e9 },
  hdfs: { name: 'HDFS', kind: 'server', price: 0.05, ms: 60, shared: true, edit: false, web: false, mbs: 3000, max: 1e9 },
}
type Job = 'covers' | 'db' | 'papers' | 'logs'
const JOBS: { id: Job; name: string; kind: SNode['kind']; gb: number; need: string }[] = [
  { id: 'covers', name: 'Cover pictures', kind: 'book', gb: 2000, need: '6 servers and browsers read them' }, { id: 'db', name: 'Shop database', kind: 'db', gb: 200, need: 'edits in place, 2 ms each' },
  { id: 'papers', name: 'Order paperwork', kind: 'doc', gb: 100, need: 'edited by two sites' }, { id: 'logs', name: 'Click records', kind: 'queue', gb: 40000, need: 'all read nightly, in 4 hours' },
]
/** Why a job can't live there, or '' if it can. */
function trouble(j: Job, w: Store): string {
  const s = STORES[w], g = JOBS.find(x => x.id === j)!, scan = (g.gb * 1000) / s.mbs / 3600
  if (g.gb > s.max) return `over ${s.max / 1000} TB, too big`
  if (j === 'covers') return !s.shared ? 'one server sees it' : !s.web && w === 'hdfs' ? 'not made for browsers' : ''
  if (j === 'db') return !s.edit ? 'can’t edit in place' : s.ms > 2 ? `${s.ms} ms, too slow` : ''
  if (j === 'papers') return !s.shared ? 'one machine at a time' : !s.edit ? 'can’t edit in place' : ''
  return scan > 4 ? `takes ${num(scan)} hours` : ''
}
const place = (c: C, j: Job) => c[j] as Store, price = (c: C, j: Job) => JOBS.find(x => x.id === j)!.gb * STORES[place(c, j)].price
const rent = (c: C) => sum(JOBS.map(j => price(c, j.id))), stuck = (c: C) => JOBS.filter(j => trouble(j.id, place(c, j.id)))
const bill = (c: C) => rent(c) + c.disks * 20 + (c.backup ? 60 : 0)

function arrayView(s0: S, c: C): Scene {
  const s = now(s0, c), n = c.disks, l = lv(c), W = 78, x0 = 360 - (n * W) / 2, back = readBack(s, c), w = wide(l, n)
  const cells: SCell[] = s.cells.map((v, i) => {
    const r = Math.floor(i / n), d = i % n, o = role(l, n, r, d), got = o.k === 'd' ? back[r * w + o.i] : null, ch = (x: number) => (o.k === 'd' ? (x === 32 ? '␣' : String.fromCharCode(x)) : `${o.k} ${x.toString(16).toUpperCase().padStart(2, '0')}`)
    if (v !== null) return { t: ch(v), tone: s.made[i] ? 'ok' : o.k === 'd' ? 'plain' : 'info', act: `scratch:${i}` }
    return o.k === 'd' ? (got !== null ? { t: ch(got), tone: 'warn' } : { t: '?', tone: 'bad', solid: true }) : { t: o.k, tone: 'dim' }
  })
  const gone = back.filter(v => v === null).length
  return {
    h: 470,
    nodes: s.dead.map((x, d) => ({ id: 'd' + d, kind: 'disk' as const, x: x0 + (d + 0.5) * W, y: 52, name: `Disk ${d + 1}`, sub: x ? 'dead' : Array.from({ length: ROWS }, (_, r) => s.cells[r * n + d]).some(v => v === null) ? 'has gaps' : '', off: x, act: x ? undefined : `fail:${d}` })),
    grids: [{ id: 'g', x: x0, y: 130, cols: n, wide: W, size: 32, title: `Six rows of blocks. ${{ '0': 'No spare information', '1': 'Every disk is a full copy', '5': 'P checks each row', '6': 'P and Q check each row, two ways', '10': 'Disks work in pairs: 1 with 2, 3 with 4' }[l]}`, cells }],
    texts: [
      { id: 'l', x: 48, y: 356, t: gone ? `What the shop reads now: ${gone} letter${gone > 1 ? 's' : ''} lost` : s.wiped ? 'What the shop reads now: the deletion, faithfully kept' : 'What the shop reads now', tone: gone || s.wiped ? 'bad' : undefined },
      { id: 't', x: 48, y: 382, t: back.map(v => (v === null ? '?' : String.fromCharCode(v))).join(''), size: 'lg', mono: true, tone: gone || s.wiped ? 'bad' : 'plain' },
      { id: 'k', x: 48, y: 412, t: 'Amber: missing, worked out from the rest of the row. Green: rebuilt. Red: gone.' }, { id: 'k2', x: 48, y: 432, t: 'Click a disk to break it, or a block to make it unreadable.' },
    ],
  }
}
function jobsView(c: C): Scene {
  const X = (i: number) => 96 + i * 176, ids = Object.keys(STORES) as Store[]
  return {
    h: 545,
    nodes: [...JOBS.map((j, i): SNode => { const t = trouble(j.id, place(c, j.id)); return { id: j.id, kind: j.kind, x: X(i), y: 60, name: j.name, sub: t || 'works', tone: t ? 'bad' : 'ok', act: `move:${j.id}` } }), ...ids.map((w, i): SNode => ({ id: 's' + w, kind: STORES[w].kind, x: X(i), y: 290, name: STORES[w].name, sub: `£${STORES[w].price * 1000} per TB`, tone: JOBS.some(j => place(c, j.id) === w) ? 'plain' : 'dim' }))],
    links: JOBS.map((j): SLink => ({ from: j.id, to: 's' + place(c, j.id), tone: trouble(j.id, place(c, j.id)) ? 'bad' : 'ok', flow: 0.5 })),
    tables: [{ id: 't', x: 30, y: 395, w: 660, title: 'Click a job to try the next store', cols: ['Job', 'Size', 'What it needs', 'Result', 'A month'], rows: JOBS.map(j => [j.name, j.gb >= 1000 ? `${j.gb / 1000} TB` : `${j.gb} GB`, j.need, trouble(j.id, place(c, j.id)) || 'works', `£${num(price(c, j.id))}`]), marks: Object.fromEntries(JOBS.flatMap((j, i) => (trouble(j.id, place(c, j.id)) ? [[`${i},3`, 'bad' as Tone]] : [[`${i},3`, 'ok' as Tone]]))) }],
  }
}
const disks = (c: C) => c.look === 'disks'
const act = (f: (s: S, c: C, a: number) => void) => (s: S, c: C, _r: unknown, a: string) => { const x = structuredClone(now(s, c)); f(x, c, +a); return x }
const storeOptions = (Object.keys(STORES) as Store[]).map(w => ({ value: w, label: STORES[w].name }))
const lab: Lab<S, C> = {
  still: true,
  cfg: { look: 'disks', level: '5', disks: 4, backup: false, covers: 'block', db: 'block', papers: 'block', logs: 'block' },
  controls: [
    { id: 'look', label: 'Look at', kind: 'choice', options: [{ value: 'disks', label: 'The disks' }, { value: 'jobs', label: 'What lives where' }] },
    { id: 'level', label: 'How the disks work together', kind: 'choice', when: disks, options: [{ value: '0', label: 'RAID 0: spread, no copies' }, { value: '1', label: 'RAID 1: every disk the same' }, { value: '5', label: 'RAID 5: one check per row' }, { value: '6', label: 'RAID 6: two checks per row' }, { value: '10', label: 'RAID 10: pairs of copies' }] },
    { id: 'disks', label: 'Disks', kind: 'number', min: 4, max: 8, step: 2, note: '12 TB and £20 a month each', when: disks },
    { id: 'backup', label: 'Copy everything elsewhere each night', kind: 'toggle', note: '£60 a month', when: disks },
    ...JOBS.map(j => ({ id: j.id, label: `${j.name} live in`, kind: 'choice' as const, options: storeOptions, when: (c: C) => !disks(c) })),
  ],
  init: c => fresh(c),
  actions: [
    { id: 'swap', label: 'Fit new disks', when: (s, c) => disks(c) && now(s, c).dead.some(Boolean), run: act(s => swap(s)) },
    { id: 'rebuild', label: 'Rebuild for 4 hours', when: (s, c) => disks(c) && canRebuild(s, c), run: act((s, c) => { rebuild(s, c) }) },
    { id: 'delete', label: 'Delete it all by mistake', tone: 'bad', when: (s, c) => disks(c) && !now(s, c).wiped, run: act((s, c) => { fill(c, s.data.map(() => 45), s); s.wiped = true; s.restored = false }) },
    { id: 'restore', label: 'Bring back last night’s copy', when: (s, c) => disks(c) && c.backup, run: act((s, c) => { swap(s); const k = s.data.length; fill(c, Array.from({ length: k }, (_, i) => (i >= k - TODAY ? 95 : TEXT.charCodeAt(i))), s); s.wiped = false; s.restored = true; s.made.fill(false) }) },
    { id: 'fail', label: 'Break a disk', tone: 'bad', hidden: true, when: (s, c) => disks(c), run: act((s, c, d) => { if (!s.dead[d]) fail(s, c, d) }) },
    { id: 'scratch', label: 'Make a block unreadable', tone: 'bad', hidden: true, when: (s, c) => disks(c), run: act((s, _c, i) => { s.cells[i] = null; s.made[i] = false }) },
    { id: 'move', label: 'Move a job', hidden: true, run: (_s, c, _r, a) => { const all = Object.keys(STORES) as Store[]; c[a as Job] = all[(all.indexOf(place(c, a as Job)) + 1) % all.length] } },
  ],
  view: (s, c) => (disks(c) ? arrayView(s, c) : jobsView(c)),
  say: (s0, c) => {
    if (!disks(c)) { const t = stuck(c); return t.length ? `${t[0].name}: ${trouble(t[0].id, place(c, t[0].id))}. ${t.length} of 4 jobs can’t work where they are.` : `All four jobs work, for £${num(rent(c))} a month.` }
    const s = now(s0, c), l = lost(s, c), m = missing(s, c), d = s.dead.filter(Boolean).length
    if (s.wiped) return 'The disks did as they were told and stored the deletion. RAID protects against broken disks, not against people.'
    if (s.restored) return 'Last night’s copy is back. The last six letters, today’s orders, were never in it.'
    if (l) return `${l} letters can’t be worked out. Too many blocks are missing from the same rows.`
    if (d) return `${d === 1 ? 'One disk is' : d + ' disks are'} dead, and everything can still be read. The array has less to fall back on until it’s rebuilt.`
    if (m) return `The new disk is filling up. Every other disk is being read from end to end. ${num(s.hours)} of 22 hours done.`
    return s.hours ? `Rebuilt in ${num(s.hours)} hours. Every block is back.` : `RAID ${c.level} on ${c.disks} disks. ${usable(c)} TB of ${c.disks * TB} can be used.`
  },
  readouts: (s, c) => disks(c)
    ? [{ name: 'Room you can use', value: `${usable(c)} of ${c.disks * TB} TB` }, { name: 'Small writes', value: `${num(writes(c))} a second` }, { name: 'Always survives', value: { '0': 'no failures', '1': `${c.disks - 1} dead disks`, '5': '1 dead disk', '6': '2 dead disks', '10': '1 dead disk' }[lv(c)] }, { name: 'Letters lost', value: num(gone(s, c)), tone: gone(s, c) ? 'bad' : 'plain' }]
    : [{ name: 'Jobs that work', value: `${4 - stuck(c).length} of 4`, tone: stuck(c).length ? 'bad' : 'ok' }, { name: 'Storage bill', value: `£${num(rent(c))} a month` }],
  missions: {
    explore: {
      title: 'Lose a disk and keep reading', say: 'Four disks work as one. In each row, three hold a letter and one holds a check, **P**, worked out from the other three. Break a disk and look at the amber letters. Then put in a new one.',
      tasks: [{ text: 'Break one disk and still read every letter', done: h => h.used('fail') > 0 && h.ever((s, c) => now(s, c).dead.some(Boolean) && !lost(s, c)) }, { text: 'Fit a new disk and rebuild all of it', done: h => h.used('rebuild') > 0 && h.ever((s, c) => s.hours > 0 && !missing(s, c)) }, { text: 'Lose letters with a single dead disk, on another level', done: h => h.ever((s, c) => now(s, c).dead.filter(Boolean).length === 1 && lost(s, c) > 0) }],
      hints: ['Click a disk at the top.', 'Fit new disks, then press Rebuild until the gaps are gone.', 'RAID 0 keeps no copies and no checks. Switch to it and break a disk.'],
      learned: 'The check is the XOR of the row, so any one missing block can be worked out from the others. That’s **RAID**: several disks that behave as one, and most levels can lose a disk.',
      solve: [['do', 'fail', '1'], ['do', 'swap'], ...Array.from({ length: 6 }, () => ['do', 'rebuild'] as ['do', string]), ['set', { level: '0' }], ['do', 'fail', '2']],
    },
    simulate: {
      title: 'Find a home for four kinds of thing', say: 'Covers, the database, shared paperwork and click records all sit on one block volume. Only one job is happy there. **Give each a home that suits how it’s used**, for £1,000 a month or less.',
      setup: { cfg: { look: 'jobs' } },
      tasks: [{ text: 'Put the covers where every server and browser can read them', done: h => !trouble('covers', place(h.c, 'covers')) }, { text: 'Make all four jobs work', done: h => !stuck(h.c).length }, { text: 'Do that for £1,000 a month or less', done: h => !stuck(h.c).length && rent(h.c) <= 1000 }],
      hints: ['Click a job, or use the menus. The result says what is wrong.', 'A database edits small pieces in place. Which stores allow that, and which is quick?', 'Covers and click records in the object store, paperwork in the shared folder, database on the block volume.'],
      learned: 'Ask how a thing is used, not what it is. Edited in place by one machine: **block**. Shared and edited: **file**. Written once and read by many: **object**.',
      solve: [['set', { covers: 'object' }], ['set', { papers: 'file' }], ['set', { logs: 'hdfs' }], ['set', { logs: 'object' }]],
    },
    break: {
      title: 'Lose a second disk before the first is back', say: 'RAID 5 on eight disks: lots of room, and one spare block a row. A disk dies and Theo fits a new one. For **22 hours** the other seven are read from end to end. Break something halfway through.',
      setup: { cfg: { disks: 8 } },
      tasks: [{ text: 'Rebuild at least two rows of a dead disk', done: h => h.used('rebuild') >= 2 && h.ever((s, c) => now(s, c).failed > 0 && s.hours >= HOURS * 2) }, { text: 'Lose letters by breaking a second disk before it’s finished', done: h => h.ever((s, c) => now(s, c).early && lost(s, c) > 0) }, { text: 'Lose a letter with one dead disk and one unreadable block', done: h => h.used('scratch') > 0 && h.ever((s, c) => { const x = now(s, c); return x.failed === 1 && lost(s, c) > 0 }) }],
      hints: ['Break a disk, fit a new one, and press Rebuild twice.', 'Now break any other disk. Look at which rows survive.', 'Use Start again or Undo. Break one disk, then click a letter in another column.'],
      learned: 'The rows already rebuilt survived. The rest had two gaps and one check. Big disks take a day to rebuild, and that day is when one more dead disk, or one bad block, costs you data.',
      solve: [['do', 'fail', '2'], ['do', 'scratch', '4'], ['do', 'swap'], ['do', 'rebuild'], ['do', 'rebuild'], ['do', 'fail', '5']],
    },
    fix: {
      title: 'Survive two disks and one mistake', say: 'Theo’s first idea is RAID 10: pairs of copies, quick to rebuild. **Break disks 1 and 2** and see. Then find a level that survives any two, and something that survives Theo.',
      setup: { cfg: { disks: 8, level: '10' } },
      tasks: [{ text: 'Lose disks 1 and 2 and still read every letter', done: h => h.ever((s, c) => { const x = now(s, c); return x.dead[0] && x.dead[1] && !lost(s, c) && !x.wiped }) }, { text: 'Do that with at least 48 TB of room', done: h => h.ever((s, c) => { const x = now(s, c); return usable(c) >= 48 && x.dead[0] && x.dead[1] && !lost(s, c) && !x.wiped }) }, { text: 'Delete everything by mistake and get last night’s copy back', done: h => h.used('delete') > 0 && now(h.s, h.c).restored }],
      hints: ['In RAID 10, disks 1 and 2 hold the same letters.', 'Two checks in each row can work out two missing blocks.', 'RAID 6 for the disks. For the mistake, turn on the nightly copy before you restore.'],
      learned: 'RAID keeps you running when disks break. It also copies every mistake to every disk at once. A **backup** is a separate copy from an earlier time, and it always misses the latest work.',
      solve: [['do', 'fail', '0'], ['do', 'fail', '1'], ['set', { level: '6' }], ['do', 'fail', '0'], ['do', 'fail', '1'], ['do', 'swap'], ['do', 'rebuild'], ['set', { backup: true }], ['do', 'delete'], ['do', 'restore']],
    },
  },
  prove: {
    title: 'Retire the noisy disk', say: 'Design all of Inkwell’s storage. The warehouse array needs **24 TB** of room and **180 small writes a second**, and must survive any two disks. Then find homes for the four jobs. **£1,150 a month** for everything.',
    start: { level: '5', disks: 6 }, hints: ['Small writes cost extra: RAID 5 needs 4 disk operations for each, RAID 6 needs 6 and RAID 10 needs 2.', 'The tests try every pair of disks, with the second one dying halfway through a rebuild.', 'RAID 6 on eight disks, a nightly copy, and only the paperwork in the shared folder.'],
    checks: c => {
      let pairs = 0, bad = 0
      for (let a = 0; a < c.disks; a++) for (let b = 0; b < c.disks; b++) if (a !== b) { const s = fresh(c); fail(s, c, a); swap(s); for (let k = 0; k < 3; k++) rebuild(s, c); fail(s, c, b); pairs++; if (lost(s, c)) bad++ }
      const w = writes(c), t = stuck(c), room = usable(c)
      return [
        { name: 'A second disk dies mid-rebuild', pass: !bad, got: bad ? `${bad} of ${pairs} orders of failure lose data` : `All ${pairs} orders of failure survive`, want: 'no loss' },
        { name: 'Room', pass: room >= 24, got: `${room} TB can be used`, want: '24 TB' },
        { name: 'Small writes', pass: w >= 180, got: `${num(w)} a second`, want: '180 a second' },
        { name: 'Someone deletes the lot', pass: c.backup, got: c.backup ? 'Back from last night’s copy' : 'Deleted on every disk, with no other copy', want: 'a copy from another time' },
        { name: 'Four jobs', pass: !t.length, got: t.length ? t.map(j => `${j.name}: ${trouble(j.id, place(c, j.id))}`).join('; ') : 'All four work', want: 'all four work' },
        { name: 'Budget', pass: bill(c) <= 1150, got: `£${num(bill(c))} a month`, want: '£1,150 at most' },
      ]
    },
    answer: { level: '6', disks: 8, backup: true, covers: 'object', db: 'block', papers: 'file', logs: 'object' },
    wrong: [{ level: '10', disks: 8, backup: true, covers: 'object', papers: 'file', logs: 'object' }, { level: '6', disks: 6, backup: true, covers: 'object', papers: 'file', logs: 'object' }, { level: '6', disks: 8, backup: false, covers: 'object', papers: 'file', logs: 'object' }, { level: '6', disks: 8, backup: true, covers: 'object', papers: 'file', logs: 'hdfs' }, { level: '1', disks: 8, backup: true, covers: 'object', papers: 'object', logs: 'object' }],
    questions: [
      { kind: 'number', ask: 'Six disks of 10 TB run as RAID 6. How much can you store?', unit: 'TB', answer: 40, within: 0, right: 'Right. Two disks’ worth of space goes on checks, so four are left.', wrong: 'RAID 6 gives up two disks’ worth of space, whatever the number of disks.' },
      { kind: 'choice', ask: 'A program that locks everyone’s files gets into the office and scrambles the shared folder. The folder is on RAID 6. What gets the files back?', options: [{ text: 'Rebuilding the array', why: 'The disks are healthy. They hold the scrambled files, with correct checks.' }, { text: 'Yesterday’s copy, kept where the program couldn’t write', right: true, why: 'Yes. You need a copy from before, and out of reach.' }, { text: 'The second check, Q', why: 'P and Q describe what’s stored now. Both were updated with each scrambled block.' }] },
      { kind: 'choice', ask: 'You put a database’s files in an object store to save money. Each order changes 8 KB of a 50 GB file. What happens?', options: [{ text: 'Objects are replaced whole, so each small change means writing the object again', right: true, why: 'Yes. Object stores have no “change these bytes in the middle”. Databases built for them write many small new objects instead.' }, { text: 'It works, but only one server can use it', why: 'That’s the limit of a block volume. An object store can be reached from anywhere.' }, { text: 'It works, and costs less', why: 'Storage is cheaper. A 50 GB write for an 8 KB change isn’t.' }] },
      { kind: 'choice', ask: 'Two disks from the same delivery fail in one week. Why is that less of a coincidence than it sounds?', options: [{ text: 'Checks wear disks out', why: 'They add some writes, but that alone doesn’t line failures up.' }, { text: 'RAID passes failures on', why: 'It passes on data. A broken motor stays where it is.' }, { text: 'They’re the same age and model, with the same hours of work, and rebuilding works them hard', right: true, why: 'Yes. The sums assume unrelated failures. Disks in one box share a history, a temperature and a power supply.' }] },
    ],
    model: 'The warehouse array is RAID 6 on eight disks. Any two can die, even during a rebuild, and we still have 72 TB. Small writes are slow, at 200 a second, which is enough for scans and paperwork.\n\nThe shop’s database has its own block volume, because it edits small pieces in place. Shared paperwork is on a shared folder. Covers and click records are written once, so they’re in the object store.\n\n**RAID isn’t our backup.** Everything is copied to another building each night, and we test bringing it back. We could still lose one day.',
    checklist: ['Matches each store to how the thing is used', 'Says what happens during a rebuild', 'Has a copy from another time and place', 'Mentions the cost in space or speed'],
    compare: { head: ['Level', 'Room from 8 disks', 'Always survives', 'Disk operations per small write'], rows: [['RAID 0', '8', 'none', '1'], ['RAID 1', '1', '7 disks', '8, one per copy'], ['RAID 5', '7', '1 disk', '4'], ['RAID 6', '6', '2 disks', '6'], ['RAID 10', '4', '1 disk, more with luck', '2']] },
  },
}
export default lab
