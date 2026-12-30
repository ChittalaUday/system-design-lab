import { num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, SNode, SLink, Tone } from '../../scene/types.ts'

// One primary takes the writes and sends its log to 1 to 3 followers. Three machines are in Leeds, one is in Rotterdam.
// A write takes 2 ms on the primary. Waiting for a follower adds the trip there and back: 0.5 ms inside Leeds, 12 ms to Rotterdam.
// Without waiting, the log reaches Leeds 0.1 s later and Rotterdam 0.2 s later. A follower replays 1,000 writes a second, one after another.
// A long report on a follower stops it replaying for 6 seconds; it goes on receiving. 2,400 reads a second; one server can do 2,000, and a write costs as much as 2 reads.
// Everyone who writes a review looks at it again, most within 2 seconds and a few up to 12 seconds later.
// If the primary is silent for longer than the wait, the follower with the longest log takes over. The switch itself takes 1 second.
const DT = 0.1, SEC = 10, READS = 2400, CAP = 2000, REPLAY = 1000, KEEP = 150
const SITE = ['Leeds', 'Leeds', 'Rotterdam', 'Leeds'], NAME = ['Leeds 1', 'Leeds 2', 'Rotterdam', 'Leeds 3']
type C = { mode: string; read: string; window: number; copies: number; wait: number; writes: number }
interface Srv { rec: number; app: number; up: boolean; busy: number; join: boolean }
interface S { srv: Srv[]; lead: number; log: number[]; pause: number; silent: number; moving: number; hasty: number; cut: boolean; lost: number; switched: number; down: number; hist: { own: number; miss: number; fail: number; over: number; ms: number; load: number }[]; missed: number }
const far = (a: number, b: number) => SITE[a] !== SITE[b]
const reach = (s: S, a: number, b: number) => !(s.cut && far(a, b))
/** Followers that are part of the design: the first `copies` machines after the primary, and still running. */
const team = (s: S, c: C) => s.srv.map((_, i) => i).filter(i => i !== s.lead && i <= c.copies && s.srv[i].up)
const top = (s: S) => s.log[s.log.length - 1]
const alive = (s: S) => s.srv[s.lead].up && s.pause <= 0 && !s.moving
const behind = (s: S, i: number) => { let k = s.log.length - 1; while (k > 0 && s.log[k] > s.srv[i].app) k--; return s.log[s.log.length - 1] <= s.srv[i].app ? 0 : (s.log.length - 1 - k) * DT }
const last = (s: S) => s.hist.slice(-SEC)
const missing = (s: S) => sum(last(s).map(h => h.miss))
const failing = (s: S) => sum(last(s).map(h => h.fail))
const over = (s: S) => sum(last(s).map(h => h.over))
const writeMs = (s: S) => { const h = last(s).filter(x => x.ms > 0); return h.length ? sum(h.map(x => x.ms)) / h.length : 0 }
const worst = (s: S, c: C) => Math.max(0, ...team(s, c).map(i => behind(s, i)))
/** How long a write takes, or null if it has to wait for a follower it can’t reach. */
function commit(s: S, c: C): number | null {
  const f = team(s, c), trip = (i: number) => (far(i, s.lead) ? 12 : 0.5), can = f.filter(i => reach(s, s.lead, i))
  const wait = c.mode === 'none' ? 0 : c.mode === 'all' ? (can.length < f.length || !f.length ? null : Math.max(...f.map(trip))) : can.length ? Math.min(...can.map(trip)) : null
  return wait === null ? null : 2 + wait + (far(0, s.lead) ? 12 : 0) // the shop is in Leeds
}
function step(s: S, c: C, rnd: () => number) {
  const n = poisson(c.writes * DT, rnd), h = { own: 0, miss: 0, fail: 0, over: 0, ms: 0, load: 0 }
  // Is there a primary? If not, wait, then promote.
  s.pause = Math.max(0, s.pause - DT)
  s.silent = alive(s) ? 0 : s.silent + DT
  if (!alive(s)) s.down += DT
  if (!s.moving && s.silent >= c.wait - 1e-6) { s.moving = 1 / DT; if (s.srv[s.lead].up) s.hasty++; s.srv[s.lead].up = false } // from here on the old primary is shut out, even if it wakes
  else if (s.moving > 1) s.moving--
  else if (s.moving) {
    const next = team(s, c).filter(i => reach(s, 0, i)).sort((a, b) => s.srv[b].rec - s.srv[a].rec || +far(0, a) - +far(0, b))[0]
    if (next !== undefined) { const at = s.srv[next].rec; s.lost += top(s) - at; s.lead = next; s.log = s.log.map(x => Math.min(x, at)); s.srv.forEach(x => { x.rec = Math.min(x.rec, at); x.app = Math.min(x.app, at) }); s.srv[next].app = at; s.pause = s.silent = s.moving = 0; s.switched++ }
  }
  const f = team(s, c), ms = alive(s) ? commit(s, c) : null, before = top(s)
  if (ms === null) h.fail = n; else h.ms = ms
  s.log.push(before + (ms === null ? 0 : n)); if (s.log.length > KEEP) s.log.shift()
  s.srv[s.lead].rec = s.srv[s.lead].app = top(s)
  // Send the log, then replay it. A write that waited for a follower is already in that follower’s log.
  const near = f.filter(i => reach(s, s.lead, i)).sort((a, b) => +far(a, s.lead) - +far(b, s.lead))
  if (alive(s)) for (const i of near) { const sync = ms !== null && (c.mode === 'all' || (c.mode === 'one' && i === near[0])); s.srv[i].rec = Math.max(s.srv[i].rec, sync ? top(s) : s.log[Math.max(0, s.log.length - (far(i, s.lead) ? 3 : 2))]) }
  for (const i of f) { const r = s.srv[i]; if (r.busy > 0) r.busy = Math.max(0, r.busy - DT); else r.app = Math.min(r.rec, r.app + REPLAY * DT); if (top(s) - r.app < 200) r.join = false }
  // Reads. The page picks a follower at random, unless the design says otherwise.
  const open = f.filter(i => reach(s, 0, i) && !s.srv[i].join), up = alive(s), load = s.srv.map(() => 0)
  if (up) load[s.lead] += n * 2
  const give = (i: number, k: number) => { load[i] += k }
  if (c.read === 'primary' || !open.length) { if (up) give(s.lead, READS * DT); else h.over += READS * DT } else for (const i of open) give(i, (READS * DT) / open.length)
  for (let k = 0; k < n; k++) { // readers looking for the review they wrote a moment ago
    const ago = 0.2 + 12 * rnd() ** 4, j = s.log.length - 1 - Math.round(ago / DT); if (j < 1) continue
    const mine = s.log[j]; if (mine === s.log[j - 1]) continue // nothing was saved then
    let at = open.length ? open[Math.floor(rnd() * open.length)] : s.lead
    if (c.read === 'primary' || (c.read === 'window' && ago <= c.window)) at = s.lead
    if (c.read === 'place' && s.srv[at].app < mine) at = open.find(i => s.srv[i].app >= mine) ?? s.lead
    if (at === s.lead && !up) continue
    h.own++; load[at]++; if (s.srv[at].app < mine) h.miss++
  }
  s.srv.forEach((_, i) => { h.over += Math.max(0, load[i] - CAP * DT) }); h.load = Math.max(...load) / (CAP * DT)
  s.missed += h.miss; s.hist = [...s.hist.slice(-(SEC - 1)), h]
}
function view(s: S, c: C): Scene {
  const f = team(s, c), up = alive(s), ms = up ? commit(s, c) : null, T = top(s), Y = [70, 172, 172, 274], X = [490, 375, 640, 490]
  const nodes: SNode[] = [{ id: 'u', kind: 'users', x: 60, y: 172, name: 'Readers', sub: missing(s) ? 'where is it?' : '2,400 reads/s', tone: missing(s) ? 'bad' : 'plain' }, { id: 'w', kind: 'server', x: 220, y: 172, name: 'Shop', sub: failing(s) ? 'can’t save' : `${num(c.writes)} writes/s`, tone: failing(s) ? 'bad' : 'plain' }]
  const links: SLink[] = [{ from: 'u', to: 'w', flow: 1.5 }]
  s.srv.forEach((r, i) => {
    if (i > c.copies && i !== s.lead) return
    const lead = i === s.lead, b = behind(s, i), off = !r.up
    nodes.push({ id: 's' + i, kind: 'db', x: X[i], y: Y[i], name: NAME[i], off, sub: off ? 'down' : lead ? (up ? 'primary' : 'silent') : r.busy > 0 ? `report, ${num(b, 1)} s behind` : b < 0.35 ? 'follower' : `${num(b, 1)} s behind`, tone: lead ? (up ? 'info' : 'bad') : b > 1 ? 'warn' : 'plain', act: lead && r.up ? 'crash' : !lead && r.up ? `report:${i}` : undefined })
    if (off) return
    const reads = c.read === 'primary' ? lead : !lead && reach(s, 0, i) && !r.join
    if (lead) links.push({ from: 'w', to: 's' + i, flow: up ? 1.4 : 0, tone: 'info', label: i === 2 ? undefined : ms === null ? 'stuck' : `writes ${num(ms, 1)} ms` })
    else { if (reads && i !== 2) links.push({ from: 'w', to: 's' + i, flow: 1 }); if (i !== 2 || s.lead !== 2) links.push({ from: 's' + s.lead, to: 's' + i, dash: c.mode === 'none' || (c.mode === 'one' && f.length > 1 && far(i, s.lead)), flow: up && reach(s, s.lead, i) ? 0.8 : 0, cut: !reach(s, s.lead, i), arrow: true }) }
  })
  return {
    zones: [{ id: 'zl', x: 305, y: 8, w: 250, h: 325, name: 'Leeds' }, { id: 'zr', x: 570, y: 8, w: 142, h: 325, name: 'Rotterdam' }], nodes, links,
    bars: [{ id: 'log', x: 30, y: 372, w: 660, title: 'Saved writes each follower hasn’t shown yet', max: Math.max(400, ...f.map(i => T - s.srv[i].app)), items: f.length ? f.map(i => ({ name: NAME[i], v: T - s.srv[i].app, text: `${num(T - s.srv[i].app)}${T - s.srv[i].rec > 0 ? `, ${num(T - s.srv[i].rec)} not received` : ', all received'}`, tone: (T - s.srv[i].app > 200 ? 'warn' : 'info') as Tone })) : [{ name: 'No followers', v: 0, text: '' }] }],
    texts: [{ id: 'sum', x: 30, y: 40, t: s.lost ? `Lost for good:\n${num(s.lost)} saved writes` : s.switched ? 'Switched over.\nNothing lost.' : '', size: 'md', tone: s.lost ? 'bad' : 'ok' }, { id: 'miss', x: 30, y: 290, t: s.missed ? `${num(s.missed)} readers couldn’t\nfind their own review` : '', size: 'md', tone: missing(s) ? 'bad' : 'plain' }],
  }
}
const lab: Lab<S, C> = {
  dt: DT, ms: 110,
  cfg: { mode: 'none', read: 'any', window: 2, copies: 2, wait: 5, writes: 200 },
  controls: [
    { id: 'mode', label: 'Before “saved”, wait for', kind: 'choice', options: [{ value: 'none', label: 'Nobody' }, { value: 'one', label: 'One follower' }, { value: 'all', label: 'Every follower' }] },
    { id: 'read', label: 'Read pages from', kind: 'choice', options: [{ value: 'primary', label: 'The primary' }, { value: 'any', label: 'Any follower' }, { value: 'window', label: 'A follower, unless you wrote lately' }, { value: 'place', label: 'A follower that has your last write' }] },
    { id: 'window', label: 'After writing, read the primary for', kind: 'number', min: 1, max: 12, unit: 's', when: c => c.read === 'window' },
    { id: 'copies', label: 'Followers', kind: 'number', min: 1, max: 3, note: 'Leeds 2, then Rotterdam, then Leeds 3' },
    { id: 'wait', label: 'Call the primary dead after', kind: 'number', min: 1, max: 15, unit: 's' },
    { id: 'writes', label: 'Writes', kind: 'number', min: 50, max: 600, step: 50, unit: '/s' },
  ],
  init: () => ({ srv: SITE.map(() => ({ rec: 0, app: 0, up: true, busy: 0, join: false })), lead: 0, log: [0], pause: 0, silent: 0, moving: 0, hasty: 0, cut: false, lost: 0, switched: 0, down: 0, hist: [], missed: 0 }),
  step, view,
  actions: [
    { id: 'report', label: 'Run a long report on a follower', when: (s, c) => team(s, c).length > 0, run: (s, c, _r, a) => { const f = team(s, c), i = a && f.includes(+a) ? +a : f[0]; s.srv[i].busy = 6 } },
    { id: 'crash', label: 'Crash the primary', tone: 'bad', when: s => s.srv[s.lead].up, run: s => { s.srv[s.lead].up = false } },
    { id: 'pause', label: 'Freeze the primary for 2 s', tone: 'bad', when: alive, run: s => { s.pause = 2 } },
    { id: 'cut', label: 'Cut the link to Rotterdam', tone: 'bad', when: s => !s.cut, run: s => { s.cut = true } },
    { id: 'mend', label: 'Mend everything', tone: 'ok', when: s => s.cut || s.srv.some(r => !r.up), run: s => { s.cut = false; s.srv.forEach((r, i) => { if (!r.up && i !== s.lead) { r.up = r.join = true; r.busy = 0 } else r.up = true }) } }, // an old primary drops what the new one never had, then catches up
  ],
  say: (s, c) => !alive(s) ? (!s.moving ? `The primary is silent. Nothing can be saved, and nobody is sure yet that it’s dead (${num(s.silent, 1)} s).` : 'A follower is taking over.') : failing(s) ? 'Every write waits for a follower that can’t be reached, so nothing is saved.' : over(s) ? 'Too many reads for the servers that answer them. Some are turned away.' : missing(s) ? `${num(missing(s))} readers in the last second refreshed and didn’t see their own review.` : s.switched && s.lost ? `The new primary never received ${num(s.lost)} writes that readers were told were saved.` : worst(s, c) > 1 ? 'A follower has fallen behind. It shows the shop as it was a few seconds ago.' : 'The followers are a fraction of a second behind.',
  readouts: (s, c) => [{ name: 'A write takes', value: failing(s) ? 'stuck' : `${num(writeMs(s), 1)} ms`, tone: failing(s) ? 'bad' : 'plain' }, { name: 'Furthest behind', value: `${num(worst(s, c), 1)} s`, tone: worst(s, c) > 1 ? 'warn' : 'plain' }, { name: 'Own review missing', value: `${num(missing(s))}/s`, tone: missing(s) ? 'bad' : 'plain' }, { name: 'Reads turned away', value: `${num(over(s))}/s`, tone: over(s) ? 'bad' : 'plain' }, { name: 'Saved, then lost', value: num(s.lost), tone: s.lost ? 'bad' : 'plain' }],
  charts: [
    { title: 'Furthest behind', unit: ' s', floor: 2, series: [{ name: 'Lag', get: worst }] },
    { title: 'Readers missing their own review', unit: '/s', floor: 20, series: [{ name: 'Missing', get: missing }] },
  ],
  missions: {
    explore: {
      title: 'Lose sight of your own review', say: 'One server takes the writes. Two followers copy it and answer the reads. They’re normally a tenth of a second behind, which nobody notices. **Give a follower something else to do** and watch it fall back.',
      tasks: [{ text: 'Get a follower more than 3 seconds behind', done: h => h.ever((s, c) => worst(s, c) > 3) }, { text: 'Have readers miss their own review for 2 seconds in a row', done: h => h.held(20, s => missing(s) > 0) }, { text: 'Read everything from the primary, and see it turn readers away', done: h => h.ever((s, c) => c.read === 'primary' && alive(s) && over(s) > 0) }],
      hints: ['Run a long report on a follower. Clicking the follower does the same.', 'Keep it running, and watch the text on the left.', 'Set Read pages from to The primary. It can answer 2,000 reads a second, and there are 2,400.'],
      learned: 'A follower shows the past. How far back depends on what else it’s doing. Reading from the primary is always up to date, and it throws away the reason you had followers.',
      solve: [['wait', 15], ['do', 'report'], ['wait', 60], ['set', { read: 'primary' }], ['wait', 25]],
    },
    simulate: {
      title: 'Decide what “saved” means', say: 'When the shop says “saved”, how many machines have the review? Waiting for a follower makes it safer and slower. **Find what each choice costs, on a good day and on a bad one.**',
      setup: { script: [['wait', 12]] },
      tasks: [{ text: 'Make each write take over 10 ms', done: h => h.ever(s => writeMs(s) > 10 && alive(s)) }, { text: 'Stop all writes without touching the primary', done: h => h.held(10, s => alive(s) && failing(s) > 0) && h.s.srv.every(r => r.up) }, { text: 'With the link still cut, save writes on two machines in under 5 ms', done: h => h.held(12, (s, c) => s.cut && c.mode === 'one' && !failing(s) && writeMs(s) < 5) }],
      hints: ['Rotterdam is 12 ms away, there and back.', 'If a write must wait for every follower, what happens when one can’t be reached?', 'Cut the link while waiting for every follower. Then change to one follower.'],
      learned: 'Waiting for every copy means the slowest one sets your speed, and any one of them can stop you. Waiting for one nearby copy costs half a millisecond and survives losing any single machine.',
      solve: [['set', { mode: 'all' }], ['wait', 20], ['do', 'cut'], ['wait', 25], ['set', { mode: 'one' }], ['wait', 30]],
    },
    break: {
      title: 'Lose the primary, and what it knew', say: 'Back to waiting for nobody, with 400 writes a second. Followers are a tenth of a second behind, and that sounds like nothing. **Crash the primary** and count. Then see what an impatient switch does.',
      setup: { cfg: { writes: 400, wait: 8 }, script: [['wait', 15]] },
      tasks: [{ text: 'Lose at least 20 writes that readers were told were saved', done: h => h.s.lost >= 20 }, { text: 'Leave the shop unable to save for 8 seconds or more', done: h => h.s.down >= 8 }, { text: 'Switch primary when the old one was only frozen', done: h => h.s.hasty > 0 }],
      hints: ['Crash the primary and keep it running until a follower takes over.', 'The shop waits 8 seconds before it calls the primary dead. That’s all downtime.', 'Mend everything. Set the wait to 1 second, then freeze the primary for 2.'],
      learned: 'Writes that hadn’t left the primary are gone, though the reader saw “saved”. A long wait means more downtime. A short one means switching for no reason, and each switch can lose writes too.',
      solve: [['do', 'crash'], ['wait', 100], ['do', 'mend'], ['wait', 10], ['set', { wait: 1 }], ['do', 'pause'], ['wait', 35]],
    },
    fix: {
      title: 'Survive it, and show people their reviews', say: 'Same load. First, crash the primary and lose **nothing**. Then run a report on a follower and make sure that every reader still finds their own review. Keep the reads on the followers.',
      setup: { cfg: { writes: 400, wait: 8 }, script: [['wait', 15]] },
      tasks: [{ text: 'Switch to a new primary without losing a saved write', done: h => h.s.switched > 0 && h.frames.some((f, i) => i > 0 && f.s.switched > h.frames[i - 1].s.switched && f.s.lost === h.frames[i - 1].s.lost && f.t - h.frames[0].t > 2) && h.used('crash') > 0 }, { text: 'Get a follower 3 seconds behind with nobody missing their review for 4 seconds', done: h => h.held(40, (s, c) => !missing(s) && c.read !== 'primary' && s.log.length > 30) && h.frames.slice(-40).some(f => worst(f.s, f.c) > 3) }, { text: 'Do that with no reads turned away', done: h => h.held(40, (s, c) => !missing(s) && !over(s) && c.read !== 'primary' && alive(s)) && h.frames.slice(-40).some(f => worst(f.s, f.c) > 3) }],
      hints: ['Before it says “saved”, the primary can wait for one follower to have it.', 'Reading the primary for 2 seconds after a write isn’t enough when a follower is 6 seconds behind.', 'Choose “A follower that has your last write”, mend the old server so there are two followers again, and run the report.'],
      learned: 'If one follower always has the write, losing the primary loses nothing. For reading your own writes, remember how far the log had got when you wrote, and only read from a copy that has got that far.',
      solve: [['set', { mode: 'one' }], ['wait', 5], ['do', 'crash'], ['wait', 100], ['do', 'mend'], ['set', { read: 'place' }], ['wait', 15], ['do', 'report'], ['wait', 70]],
    },
  },
  prove: {
    title: 'Write the shop’s failover plan', say: 'The tests crash the primary, freeze it for 2 seconds, cut the link to Rotterdam and run a report on a follower, all with 400 writes a second. **No saved review may be lost, and nobody may miss their own.**',
    start: { writes: 400, wait: 1 }, hints: ['Start with what “saved” must mean if one machine can vanish.', 'After a switch there’s one follower fewer. Can the rest answer 2,400 reads a second?', 'The wait must be longer than a freeze, and short enough for the 8-second limit.'],
    checks: c0 => {
      const c = { ...c0, writes: 400 }, seeds = [1, 2, 3], end = (f: ReturnType<typeof run<S, C>>) => f.at(-1)!.s
      const A = seeds.map(k => run(lab, c, 260, [[60, 'crash']], k)), B = seeds.map(k => run(lab, c, 200, [[40, 'pause']], k)), D = seeds.map(k => run(lab, c, 200, [[40, 'cut'], [60, 'report']], k))
      const lost = Math.max(...A.map(f => end(f).lost)), down = Math.max(...A.map(f => end(f).down)), sw = Math.max(...B.map(f => end(f).switched)), miss = Math.max(...[...A, ...D].map(f => end(f).missed)), stuck = Math.max(...D.map(f => sum(f.map(x => (x.s.hist.at(-1)?.fail ?? 0)))))
      const shut = Math.max(...[...A.map(f => f.slice(60 + (c.wait + 3) * 10)), ...D].map(f => Math.max(0, ...f.map(x => over(x.s))))), ms = Math.max(...D.map(f => writeMs(f[35].s)))
      return [
        { name: 'The primary crashes', pass: lost === 0 && down <= 8, got: `${num(lost)} saved writes lost, ${num(down, 1)} s without saving`, want: 'none lost, 8 seconds at most' },
        { name: 'A short freeze', pass: sw === 0, got: sw ? 'It switched to a new primary for nothing' : 'It waited, and carried on', want: 'no switch' },
        { name: 'Your own review', pass: miss === 0, got: miss ? `${num(miss)} readers couldn’t find theirs` : 'Everybody found theirs', want: 'nobody misses it' },
        { name: 'Rotterdam cut off', pass: stuck === 0, got: stuck ? `${num(stuck)} writes couldn’t be saved` : 'Writes carried on', want: 'writes carry on' },
        { name: 'Speed', pass: ms > 0 && ms < 5 && shut === 0, got: `${num(ms, 1)} ms to save${shut ? `, ${num(shut)} reads a second turned away` : ''}`, want: 'under 5 ms, and no reads turned away' },
      ]
    },
    answer: { mode: 'one', read: 'place', copies: 3, wait: 5 }, wrong: [{ mode: 'none', read: 'place', copies: 3, wait: 5 }, { mode: 'all', read: 'place', copies: 3, wait: 5 }, { mode: 'one', read: 'window', window: 2, copies: 3, wait: 5 }, { mode: 'one', read: 'primary', copies: 3, wait: 5 }, { mode: 'one', read: 'place', copies: 2, wait: 5 }],
    questions: [
      { kind: 'number', ask: 'A primary takes 500 writes a second and doesn’t wait for its followers, which are 0.4 seconds behind. It dies. About how many saved writes are lost?', unit: 'writes', answer: 200, within: 10, right: 'Right. 500 × 0.4 = 200. Lag is the size of the hole.', wrong: 'Multiply the writes per second by the seconds that hadn’t been sent.' },
      { kind: 'choice', ask: 'A member changes their display name, and the next page shows the old one. What do you change?', options: [{ text: 'Send all reads to the primary', why: 'It works, and it puts every reader’s load on one machine to help one person.' }, { text: 'Read that member’s own profile from the primary, or from a copy known to have the change', right: true, why: 'Yes. Only the person who made the change needs to see it at once.' }, { text: 'Add more followers', why: 'More copies means more places to be behind.' }] },
      { kind: 'choice', ask: 'Two offices each have a primary, and both accept writes. Both change the price of the same book in the same second. What happens?', options: [{ text: 'The databases must settle a conflict, and one price may be dropped', right: true, why: 'Yes. Neither knew of the other in time. You need a rule for who wins, or a design where only one office may change a price.' }, { text: 'The second office is told to try again', why: 'It would need to ask the first office before each write, and then it isn’t a second primary.' }, { text: 'Nothing, replication sorts it out', why: 'Replication carries both changes. It can’t know which one was meant.' }] },
      { kind: 'order', ask: 'Put a safe switch to a new primary in order.', items: ['Notice that the primary has been silent for long enough', 'Pick the follower with the longest log', 'Make sure the old primary can’t take writes', 'Send new writes to the new primary'], right: 'Right. The old one is shut out before the new one starts, so there are never two.', wrong: 'Detect, choose, shut out the old one, and only then open the new one.' },
    ],
    model: 'The primary says “saved” once **one other machine** has the write. Leeds 2 is normally first, so it costs half a millisecond. Rotterdam copies along behind and never holds up a sale.\n\nReads go to three followers. After you write, the page remembers how far the log had got, and only uses a follower that has reached that point.\n\nWe call the primary dead after 5 seconds of silence. That means about 6 seconds without saving, and it doesn’t panic at a 2-second freeze. The old primary is shut out before it may come back.',
    checklist: ['Says how many machines have a write before “saved”', 'States how much could be lost, and how long we’d be down', 'Says how readers see their own changes', 'Says what stops two primaries at once'],
    compare: { head: ['Design', 'Good for', 'Watch out for'], rows: [['One primary, no waiting', 'Fast writes, many readers', 'A crash loses the last moments'], ['One primary, wait for one', 'Data you’ve promised to keep', 'Writes stop if no follower can be reached'], ['One primary, wait for all', 'Very few copies, close together', 'The slowest or a dead copy stops everything'], ['Two or more primaries', 'Writing in several places, or offline', 'Two people change the same thing']] },
  },
}
export default lab
