import { num, poisson, run, sum, type History, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SCell, Scene } from '../../scene/types.ts'

// The stock service runs on 6 servers. 20 checkout programs call it 100 times a second between them, picking an address at random
// from their own copy of the list. A server handles 40 calls a second and refuses the rest. A dead address costs half a second, then fails.
// Every new server gets a new address and takes 3 s to start. A crashed one is replaced after 10 s. A rollout replaces 3 at a time.
// Servers tell the registry they are alive; 3 beats in 100 get lost. An entry is dropped when nothing has been heard for (missed x beat), plus 0.6 s of grace.
// "Keep": the registry drops nobody while more than a quarter of its entries have missed their latest beat (Eureka works from the share of
// beats that arrive, too), and a caller keeps its copy if the registry doesn't answer.
// Traffic to the registry is worked out for the whole shop: 300 servers that all beat, and all fetch lists, at these settings.
const CALLERS = 20, RATE = 100, CAP = 40, SEC = 2, N = 6, BOOT = 3, LOST = 0.03, GRACE = 0.6, SHOP = 300
type C = { source: string; beat: number; miss: number; refresh: number; retry: boolean; drain: number; keep: boolean }
interface Srv { id: number; from: number; up: boolean; bye: boolean; hid: boolean; beat: number; heard: number }
interface Tick { came: number; fail: number; dead: number }
interface S { t: number; next: number; srv: Srv[]; page: number[]; copy: { at: number; ids: number[] }[]; down: boolean; hold: boolean; due: number[]; roll: { left: number[]; now: number[]; stage: 'boot' | 'drain'; at: number; began: number } | null; rolls: number; took: number; died: number; clean: number; hist: Tick[]; came: number; fail: number; dead: number; wrong: number }
const live = (s: S) => s.srv.filter(v => v.up && s.t >= v.from - 1e-6), listed = (s: S) => s.srv.filter(v => v.heard > -1e6), lost = (s: S, id: number) => !s.srv.find(v => v.id === id)?.up
const stale = (s: S) => s.copy.filter(k => k.ids.some(id => lost(s, id))).length
const last = (s: S, k: keyof Tick) => sum(s.hist.slice(-2 * SEC).map(h => h[k])), rate = (s: S, k: 'fail' | 'dead') => last(s, k) / Math.max(1, last(s, 'came'))
const traffic = (c: C) => SHOP / c.beat + SHOP / c.refresh
const spawn = (s: S) => { s.srv.push({ id: s.next++, from: s.t + BOOT, up: true, bye: false, hid: false, beat: -1e9, heard: -1e9 }) }
const kill = (s: S, id: number) => { const v = s.srv.find(x => x.id === id); if (v?.up) { v.up = false; if (s.copy.some(k => k.ids.includes(id))) s.died = s.t } }

function rollout(s: S, c: C) {
  const r = s.roll; if (!r || s.t < r.at - 1e-6) return
  if (r.stage === 'boot') { r.stage = 'drain'; r.at = s.t + c.drain; for (const v of s.srv) if (c.drain && r.now.includes(v.id) && v.up) { v.bye = true; if (!s.down) v.heard = -1e9 } if (c.drain) return }
  r.now.forEach(id => kill(s, id))
  if (!r.left.length) { s.rolls++; s.took = s.t - r.began; s.roll = null; return }
  r.now = r.left.splice(0, 3); r.now.forEach(() => spawn(s)); r.stage = 'boot'; r.at = s.t + BOOT + 0.5
}
function step(s: S, c: C, rnd: Rnd, t: number) {
  s.t = t
  while (s.due.length && s.due[0] <= t) { s.due.shift(); spawn(s) }
  rollout(s, c)
  for (const v of live(s)) if (!v.bye && t - v.beat >= c.beat - 1e-6) { const first = v.beat < -1e6; v.beat = t; if (!s.down && !v.hid && (first || rnd() >= LOST)) v.heard = t }
  if (!s.down) {
    const all = listed(s), quiet = all.filter(v => t - v.heard > c.beat + GRACE); s.hold = c.keep && quiet.length > all.length / 4
    if (!s.hold) for (const v of quiet) if (t - v.heard > c.miss * c.beat + GRACE) { v.heard = -1e9; if (v.up) s.wrong++ }
  }
  const now = listed(s).map(v => v.id)
  for (const k of s.copy) { k.at = Math.min(k.at, t + c.refresh); if (t >= k.at - 1e-6) { k.at = t + c.refresh; if (c.source === 'wiki') k.ids = [...s.page]; else if (!s.down) k.ids = [...now]; else if (!c.keep) k.ids = [] } }
  const h: Tick = { came: 0, fail: 0, dead: 0 }, load: Record<number, number> = {}, ok = new Set(live(s).map(v => v.id)), take = (id: number) => { load[id] = (load[id] ?? 0) + 1 }
  for (const k of s.copy) for (let n = poisson(RATE / CALLERS / SEC, rnd); n > 0; n--) {
    h.came++; const a = k.ids[Math.floor(rnd() * k.ids.length)]
    if (a === undefined) { h.fail++; continue }
    if (ok.has(a)) { take(a); continue }
    h.dead++; const rest = k.ids.filter(x => x !== a), b = rest[Math.floor(rnd() * rest.length)]
    if (c.retry && b !== undefined && ok.has(b)) take(b); else h.fail++
  }
  h.fail += sum(Object.values(load).map(n => Math.max(0, n - CAP / SEC)))
  s.came += h.came; s.fail += h.fail; s.dead += h.dead; s.hist = [...s.hist.slice(1 - 4 * SEC), h]
  s.srv = s.srv.filter(v => v.up || v.heard > -1e6 || s.page.includes(v.id) && c.source === 'wiki' || s.copy.some(k => k.ids.includes(v.id)))
  if (s.died > s.clean && !stale(s)) s.clean = t
}

const name = (id: number) => `.${id}`
function view(s: S, c: C): Scene {
  const wiki = c.source === 'wiki', V = s.srv.slice(0, 18), wide = Math.min(66, Math.floor(540 / Math.max(1, V.length))), up = live(s), all = listed(s), bad = rate(s, 'fail'), hid = s.srv.some(v => v.hid)
  const row = (f: (v: Srv) => SCell) => V.map(f), few = V.length > 12
  return {
    h: 558,
    nodes: [
      { id: 's', kind: 'server', x: 75, y: 60, name: 'Stock', sub: `${up.length} running`, tone: up.length < 4 ? 'warn' : 'plain' },
      { id: 'r', kind: wiki ? 'doc' : 'db', x: 75, y: 205, name: wiki ? 'Wiki page' : 'Registry', sub: wiki ? `${s.page.length} addresses` : s.down ? 'not answering' : s.hold ? 'dropping nobody' : `${all.length} on its list`, tone: !wiki && s.down ? 'bad' : !wiki && s.hold ? 'warn' : 'plain', off: !wiki && s.down },
      { id: 'c', kind: 'laptop', x: 75, y: 390, name: 'Checkout', sub: bad > 0.02 ? `${Math.round(bad * 100)} in 100 fail` : '20 callers', tone: bad > 0.2 ? 'bad' : bad > 0.02 ? 'warn' : 'ok' },
    ],
    links: [{ from: 's', to: 'r', dash: wiki, cut: !wiki && (s.down || hid), flow: wiki ? 0 : 1, label: wiki ? 'by hand' : 'I’m alive' }, { from: 'r', to: 'c', cut: !wiki && s.down, flow: 0.6, label: 'the list' }],
    grids: [
      { id: 'srv', x: 160, y: 48, cols: Math.max(1, V.length), size: 34, wide, title: 'Stock servers. Click one to crash it', cells: row(v => ({ t: name(v.id), tone: !v.up ? 'bad' : s.t < v.from ? 'dim' : v.bye ? 'warn' : 'ok', act: v.up && s.t >= v.from ? `crash:${v.id}` : undefined })) },
      { id: 'reg', x: 160, y: 190, cols: Math.max(1, V.length), size: 30, wide, title: wiki ? 'On the wiki page' : 'In the registry: seconds since it heard from each', cells: row(v => wiki ? (s.page.includes(v.id) ? { t: few ? 'x' : 'yes', tone: v.up ? 'ok' : 'bad' } : { tone: 'dim' }) : v.heard > -1e6 ? { t: num(s.t - v.heard), tone: !v.up ? 'bad' : s.t - v.heard > c.beat + GRACE ? 'warn' : 'ok' } : { tone: 'dim' }) },
      { id: 'cp', x: 160, y: 255, cols: Math.max(1, V.length), size: 14, wide, title: 'What each of the 20 callers has on its own copy', cells: s.copy.flatMap(k => row(v => k.ids.includes(v.id) ? { tone: v.up ? 'ok' : 'bad', solid: !v.up } : { tone: 'plain' })) },
    ],
    texts: [
      { id: 'k1', x: 160, y: 98, t: 'Green: running. Grey: starting. Amber: leaving. Red: gone.' },
      { id: 'k2', x: 160, y: 136, t: s.roll ? 'Rolling out: three at a time, each with a new address.' : wiki ? 'Somebody has to notice, and edit the page.' : s.down ? 'The registry is down. The servers are fine.' : hid ? 'Five servers can’t reach the registry. Callers can reach them.' : s.hold ? 'Too many are quiet at once, so nobody is dropped.' : 'Every server reports for itself.', size: 'md' },
      { id: 'k3', x: 160, y: 552, t: 'Solid red: an address where nobody answers.' },
    ],
  }
}
const room = (s: S) => s.srv.length + s.due.length
const fit: Partial<C> = { source: 'reg', beat: 3, miss: 2, refresh: 4, retry: true, drain: 8, keep: true }
const since = (h: History<S, C>, f: (s: S) => boolean) => h.frames.findLastIndex((x, i) => i > 0 && f(x.s) && !f(h.frames[i - 1].s))
const lab: Lab<S, C> = {
  dt: 1 / SEC, ms: 170,
  cfg: { source: 'reg', beat: 10, miss: 3, refresh: 30, retry: false, drain: 0, keep: false },
  controls: [
    { id: 'source', label: 'Callers get addresses from', kind: 'choice', options: [{ value: 'wiki', label: 'Wiki page' }, { value: 'reg', label: 'Registry' }] },
    { id: 'beat', label: 'Servers report every', kind: 'number', min: 1, max: 30, unit: 's', when: c => c.source === 'reg' },
    { id: 'miss', label: 'Drop after this many missed', kind: 'number', min: 1, max: 6, unit: 'reports', when: c => c.source === 'reg' },
    { id: 'refresh', label: 'Callers fetch the list every', kind: 'number', min: 1, max: 60, unit: 's', when: c => c.source === 'reg' },
    { id: 'retry', label: 'If an address fails, try another', kind: 'toggle' },
    { id: 'drain', label: 'Planned stop: leave the list, then wait', kind: 'number', min: 0, max: 30, unit: 's', note: '0 means it stops without a word', when: c => c.source === 'reg' },
    { id: 'keep', label: 'When in doubt, keep the old list', kind: 'toggle', note: 'If many go quiet at once, or the registry is down', when: c => c.source === 'reg' },
  ],
  init: c => ({ t: 0, next: 11 + N, srv: Array.from({ length: N }, (_, i) => ({ id: 11 + i, from: 0, up: true, bye: false, hid: false, beat: -(i / N) * c.beat, heard: -(i / N) * c.beat })), page: Array.from({ length: N }, (_, i) => 11 + i), copy: Array.from({ length: CALLERS }, (_, i) => ({ at: +(((i * 7) % CALLERS) / CALLERS * c.refresh).toFixed(1), ids: Array.from({ length: N }, (_, j) => 11 + j) })), down: false, hold: false, due: [], roll: null, rolls: 0, took: 0, died: -1, clean: -1, hist: [], came: 0, fail: 0, dead: 0, wrong: 0 }),
  step, view,
  actions: [
    { id: 'crash', label: 'Crash a server', tone: 'bad', when: s => live(s).some(v => !v.bye) && room(s) <= 16, run: (s, _c, _r, arg) => { const v = arg ? live(s).find(x => x.id === +arg) : live(s).find(x => !x.bye); if (v) { kill(s, v.id); if (!s.roll?.now.includes(v.id)) s.due.push(s.t + 10) } } },
    { id: 'roll', label: 'Roll out a new version', when: s => !s.roll && !s.due.length && room(s) <= 12 && live(s).length > 0, run: s => { s.roll = { left: live(s).map(v => v.id), now: [], stage: 'drain', at: s.t, began: s.t } } },
    { id: 'stop', label: 'Stop the registry', tone: 'bad', when: (s, c) => c.source === 'reg' && !s.down, run: s => { s.down = true } },
    { id: 'hide', label: 'Hide five servers from the registry', tone: 'bad', when: (s, c) => c.source === 'reg' && !s.srv.some(v => v.hid) && live(s).length > 1, run: s => { live(s).slice(0, 5).forEach(v => { v.hid = true }) } },
    { id: 'mend', label: 'Mend the registry and network', tone: 'ok', when: s => s.down || s.srv.some(v => v.hid), run: s => { s.down = false; s.srv.forEach(v => { v.hid = false }) } },
    { id: 'tidy', label: 'Correct the list by hand', when: (s, c) => c.source === 'wiki' ? s.page.join() !== live(s).map(v => v.id).join() : !s.down && listed(s).some(v => !v.up), run: s => { s.page = live(s).map(v => v.id); for (const v of s.srv) if (!v.up) v.heard = -1e9 } },
  ],
  say: (s, c) => {
    const st = stale(s), f = Math.round(rate(s, 'fail') * 100), none = s.copy.filter(k => !k.ids.length).length
    if (c.source === 'reg' && s.down) return none ? `The registry is down and ${none} of 20 callers have an empty list. All the servers are fine.` : 'The registry is down. Callers carry on with the copy they have.'
    if (st) return `${st} of 20 callers still have a dead address.${f > 1 ? ` ${f} calls in 100 fail.` : ''}`
    if (s.srv.some(v => v.hid) && f > 10) return `The registry has dropped healthy servers. The few that are left refuse ${f} calls in 100.`
    if (c.source === 'reg' && s.hold) return 'So many servers went quiet at once that the registry suspects itself. It drops nobody.'
    return s.roll ? 'New servers are starting, and old ones are leaving.' : c.source === 'wiki' ? 'The page is right, for now.' : 'Every caller’s list matches the servers that are running.'
  },
  readouts: (s, c) => [
    { name: 'Failed calls', value: num(s.fail), tone: s.fail > 20 ? 'bad' : 'plain' }, { name: 'Hit a dead address', value: num(s.dead), tone: s.dead > 50 ? 'warn' : 'plain' },
    { name: 'Last death cleared in', value: s.died < 0 ? 'none yet' : s.clean < s.died ? `${num(s.t - s.died)} s so far` : `${num(s.clean - s.died, 1)} s`, tone: s.died >= 0 && (s.clean < s.died ? s.t : s.clean) - s.died > 12 ? 'warn' : 'plain' },
    { name: 'Healthy ones dropped', value: num(s.wrong), tone: s.wrong ? 'warn' : 'plain' }, { name: 'Registry traffic', value: c.source === 'wiki' ? 'none' : `${num(traffic(c))}/s`, tone: c.source === 'reg' && traffic(c) > 200 ? 'warn' : 'plain' },
  ],
  charts: [
    { title: 'Calls in every 100', floor: 20, series: [{ name: 'Failed', get: s => rate(s, 'fail') * 100 }, { name: 'Hit a dead address', get: s => rate(s, 'dead') * 100 }] },
    { title: 'Callers with a dead address', floor: 20, series: [{ name: 'Callers', get: stale }] },
  ],
  missions: {
    explore: {
      title: 'Keep the wiki page right', say: 'The stock service runs on six servers, and their addresses are on a **wiki page**. A new version replaces every server, and each new one gets a new address. **Roll it out** and see who notices.',
      setup: { cfg: { source: 'wiki', refresh: 4, beat: 3, miss: 2 }, script: [['wait', 10]] },
      tasks: [{ text: 'Roll out a new version and get half of all calls failing', done: h => h.used('roll') > 0 && h.ever(s => rate(s, 'fail') >= 0.5) }, { text: 'Correct the page by hand and see calls succeed again', done: h => h.used('tidy') > 0 && h.c.source === 'wiki' && !h.s.roll && h.ever(s => rate(s, 'fail') >= 0.5) && rate(h.s, 'fail') < 0.02 }, { text: 'Switch to the registry, roll out again, and let it sort itself out', done: h => { const i = h.frames.findLastIndex(f => f.c.source === 'wiki'); return h.c.source === 'reg' && h.s.rolls > h.frames[Math.max(0, i)].s.rolls && !stale(h.s) && live(h.s).length >= N } }],
      hints: ['Use Roll out a new version, then press play.', 'When the rollout is over, use Correct the list by hand. Callers pick it up within a few seconds.', 'Set Callers get addresses from to Registry, then roll out once more and wait.'],
      learned: 'Something has to keep a list of who is running **now**. A **service registry** does that by letting each server report for itself, and by dropping the ones that go quiet.',
      solve: [['do', 'roll'], ['wait', 24], ['do', 'tidy'], ['wait', 16], ['set', { source: 'reg' }], ['wait', 12], ['do', 'roll'], ['wait', 40]],
    },
    simulate: {
      title: 'Notice a death in 12 seconds', say: 'The registry works, and it’s slow to notice. Get a crashed server off **every caller’s list within 12 seconds**. All 300 of the shop’s servers will use your settings, and the registry copes with 200 messages a second.',
      setup: { script: [['wait', 20]] },
      tasks: [{ text: 'Crash a server and see callers still trying it 20 seconds later', done: h => h.used('crash') > 0 && h.s.died >= h.frames[0].t && h.s.clean < h.s.died && h.s.t - h.s.died >= 20 }, { text: 'Clear a crashed server from every list within 12 seconds', done: h => h.used('crash') > 0 && h.s.died >= h.frames[0].t && h.s.clean >= h.s.died && h.s.clean - h.s.died <= 12 && h.s.clean === h.s.t }, { text: 'With traffic at 200 a second or less, clear one that fast and go 20 seconds without dropping a healthy server', done: h => { const A = h.frames.at(-41); return h.held(40, (s, c) => traffic(c) <= 200 && !s.roll && c.miss * c.beat + c.refresh <= 13) && h.s.wrong === A!.s.wrong && h.s.clean >= h.s.died && h.s.clean - h.s.died <= 12 && h.used('crash') > 0 && h.s.t - h.s.died >= 20 && h.s.died >= h.frames[0].t } }],
      hints: ['The wait has two parts: the registry has to notice, and then each caller has to fetch the new list.', 'Missed reports × seconds between them, plus the fetch interval, must come to about 11. One missed report is too few: reports do get lost.', 'Try a report every 3 seconds, drop after 2 missed, and fetch every 4 seconds.'],
      learned: 'Time to route around a death = time to **notice** + time to **tell everyone**. Cutting either costs traffic, and dropping a server after one missed report throws out healthy ones.',
      solve: [['do', 'crash'], ['wait', 60], ['set', { beat: 3 }], ['set', { miss: 2 }], ['set', { refresh: 4 }], ['wait', 40], ['do', 'crash'], ['wait', 75]],
    },
    break: {
      title: 'Break a healthy shop', say: 'Six healthy servers, and every caller reads the registry. Break the shop **without touching a single stock server**: first stop the registry, then mend it and hide five servers from it.',
      setup: { cfg: { ...fit, keep: false }, script: [['wait', 20]] },
      tasks: [{ text: 'Get 9 calls in 10 failing while all six servers run', done: h => h.used('stop') > 0 && h.s.down && live(h.s).length >= N && rate(h.s, 'fail') >= 0.9 }, { text: 'Mend it, and get back to nearly no failed calls', done: h => h.used('mend') > 0 && !h.s.down && h.ever(s => rate(s, 'fail') >= 0.9) && rate(h.s, 'fail') < 0.02 }, { text: 'Hide five servers and lose 300 calls, because the one still listed can’t cope', done: h => { const i = since(h, s => s.srv.some(v => v.hid)); return i > 0 && !h.s.down && h.s.srv.some(v => v.hid) && h.s.fail - h.frames[i].s.fail >= 300 } }],
      hints: ['Use Stop the registry and wait for the callers to fetch their lists.', 'Use Mend the registry and network, then give the servers a few seconds to report again.', 'Use Hide five servers from the registry. They still answer callers, but it can’t hear them.'],
      learned: 'A registry hears silence. It can’t tell a **dead server** from a **broken wire**, and if everyone believes it, one small fault takes down everything it lists.',
      solve: [['do', 'stop'], ['wait', 14], ['do', 'mend'], ['wait', 24], ['do', 'hide'], ['wait', 40]],
    },
    fix: {
      title: 'Doubt the silence', say: 'Same shop, same faults. Make it survive a **registry that stops** and a **network that hides servers**. Then roll out a new version, and look closely at what your fix does to the old addresses.',
      setup: { cfg: { ...fit, keep: false, drain: 0 }, script: [['wait', 20]] },
      tasks: [{ text: 'Keep failed calls under 2 in 100 for 15 seconds with the registry down', done: h => h.held(30, s => s.down && rate(s, 'fail') < 0.02) }, { text: 'Do the same with five servers hidden', done: h => h.held(30, s => !s.down && s.srv.filter(v => v.hid).length >= 5 && rate(s, 'fail') < 0.02) }, { text: 'With that protection on, finish a rollout in which fewer than 10 calls hit a dead address', done: h => { const i = since(h, s => !!s.roll); return i > 0 && !h.s.roll && h.s.rolls > h.frames[i].s.rolls && h.c.keep && h.frames.slice(i).every(f => f.c.keep) && h.s.dead - h.frames[i].s.dead < 10 && !stale(h.s) } }],
      hints: ['An old list is nearly right. An empty one is useless. Which setting prefers the old one?', 'Mend everything before the rollout. Then watch the red columns: the registry thinks it’s the one at fault, so it keeps dead addresses too.', 'Set Planned stop to 8 seconds. A server that says goodbye never has to be guessed about.'],
      learned: 'When a lot goes quiet at once, **keep the last good list** and let retries cover the gaps. The price is that real deaths linger, so planned stops should **leave the list first** and stop later.',
      solve: [['set', { keep: true }], ['do', 'stop'], ['wait', 34], ['do', 'mend'], ['wait', 12], ['do', 'hide'], ['wait', 34], ['do', 'mend'], ['wait', 12], ['set', { drain: 8 }], ['do', 'roll'], ['wait', 60]],
    },
  },
  prove: {
    title: 'Discovery for 300 servers', say: 'Choose the settings for the whole shop. The tests crash a server, roll out a version, stop the registry, hide servers from it, and leave it alone for two minutes to see **who gets dropped by mistake**.',
    start: { source: 'reg' }, hints: ['Add up the worst case: missed reports × interval, then the fetch interval on top.', 'A planned stop has to wait longer than the slowest caller takes to fetch a new list.', 'Two missed reports is the fewest that tells a lost message from a dead server. Then share the 200 messages between reporting and fetching.'],
    checks: c => {
      const K = [1, 2], reg = c.source === 'reg', go = (n: number, script: [number, string][], k: number) => run(lab, c, n, script, k), share = (f: { s: S }[], a: number, b: number) => (f[b].s.fail - f[a].s.fail) / Math.max(1, f[b].s.came - f[a].s.came)
      const crash = K.map(k => go(130, [[20 + k, 'crash']], k)), worst = Math.max(...crash.map(f => { const e = f.at(-1)!.s; return e.clean >= e.died ? e.clean - e.died : 99 })), hurt = Math.max(...crash.map(f => share(f, 20, 130)))
      const roll = K.map(k => go(150, [[20 + k, 'roll']], k).at(-1)!.s), dead = Math.max(...roll.map(e => e.dead)), took = Math.max(...roll.map(e => e.rolls ? e.took : 99))
      const off = reg ? Math.max(...K.map(k => share(go(100, [[20, 'stop']], k), 25, 99))) : 0, hid = reg ? Math.max(...K.map(k => share(go(100, [[20, 'hide']], k), 25, 99))) : 0, wrong = Math.max(...K.map(k => go(240, [], k).at(-1)!.s.wrong))
      const p = (x: number) => `${num(x * 100, x < 0.1 ? 1 : 0)}%`
      return [
        { name: 'A server crashes', pass: worst <= 12 && hurt <= 0.002, got: `${worst > 60 ? 'Still on a list after 50 seconds' : `Off every list in ${num(worst, 1)} seconds`}, ${p(hurt)} of calls failed`, want: '12 seconds and 0.2% at most' },
        { name: 'A rollout', pass: dead < 10 && took <= 45, got: `${num(dead)} calls hit a dead address, done in ${took > 90 ? 'over 60' : num(took)} seconds`, want: 'fewer than 10, in 45 seconds' },
        { name: 'The registry stops for 40 seconds', pass: reg && off <= 0.01, got: reg ? `${p(off)} of calls failed` : 'There is no registry', want: '1% at most' },
        { name: 'Five servers hidden from it', pass: reg && hid <= 0.01, got: reg ? `${p(hid)} of calls failed` : 'There is no registry', want: '1% at most' },
        { name: 'Two quiet minutes', pass: reg && wrong <= 2, got: reg ? `${wrong} healthy server${wrong === 1 ? '' : 's'} dropped` : 'Nobody checks at all', want: '2 at most' },
        { name: 'Registry traffic, 300 servers', pass: reg && traffic(c) <= 200, got: reg ? `${num(traffic(c))} messages a second` : 'none', want: '200 at most' },
      ]
    },
    answer: fit, wrong: [{ ...fit, source: 'wiki' }, { ...fit, keep: false }, { ...fit, drain: 0 }, { ...fit, retry: false }, { ...fit, miss: 1 }, { ...fit, beat: 1, refresh: 1 }, { ...fit, drain: 30 }, { ...fit, beat: 10, refresh: 10 }],
    questions: [
      { kind: 'number', ask: 'Servers report every 10 seconds and are dropped after 3 missed reports. Callers fetch the list every 30 seconds. A server crashes right after reporting. How many seconds until the last caller has stopped using it, at worst?', unit: 'seconds', answer: 60, within: 2, right: 'Right. Up to 30 seconds to notice, then up to 30 more for the unluckiest caller to fetch the new list.', wrong: 'Add the longest time to notice (interval × missed reports) to the longest time until a caller’s next fetch.' },
      { kind: 'choice', ask: 'At 14:00 the registry hears nothing from 80 of its 100 servers. Sales are normal. What should it do?', options: [{ text: 'Drop the 80, since it hasn’t heard from them', why: 'Sales are normal, so they’re alive. Every caller would then crowd onto the 20 that are left.' }, { text: 'Keep all 100 on the list and raise an alarm', right: true, why: 'Yes. Eighty deaths in one moment with no effect on sales is much less likely than one broken network link.' }, { text: 'Empty the list so callers know something is wrong', why: 'An empty list stops the whole shop. An old one is still mostly right.' }] },
      { kind: 'order', ask: 'Put a planned stop in the order that loses no calls.', items: ['A replacement starts and reports to the registry', 'The old server takes itself off the list', 'Callers fetch the new list while the old server keeps answering', 'It finishes the calls it still has', 'It stops'], right: 'Right. The gap between leaving the list and stopping is what the callers need.', wrong: 'A server must keep answering until every caller has had time to hear that it’s leaving.' },
      { kind: 'choice', ask: 'A service is found by its DNS name, and answers may be kept for 30 seconds. Ten minutes after a move, one program still calls the old address. What’s the likeliest reason?', options: [{ text: 'DNS changes always take a day to spread', why: 'Resolvers that follow the rules ask again after 30 seconds.' }, { text: 'The registry is down', why: 'Then other programs would be affected too, and new lookups would fail.' }, { text: 'The program looked the name up once at start, or kept its connection open', right: true, why: 'Yes. The time limit on an answer only helps a program that asks again.' }] },
    ],
    model: 'Each server reports to the registry every 3 seconds and is dropped after 2 missed reports. Checkout fetches the list every 4 seconds, so a dead server is off every list in about 11 seconds. Until then, a failed call tries another address.\n\nA server that’s about to stop leaves the list first and keeps answering for 8 seconds. If more than a quarter of the servers go quiet together, the registry drops nobody. If the registry itself is down, checkout uses the copy it has.\n\n**What it costs:** 175 messages a second across the shop. When many servers really do die together, their addresses stay on the list until somebody looks, and each call that finds one loses half a second.',
    checklist: ['Adds up the time to notice and the time to tell everyone', 'Says what callers do when the registry is down', 'Treats a planned stop differently from a crash', 'Says how a healthy server could be dropped, and what stops it'],
    compare: { head: ['Way to find a server', 'Good for', 'Watch out for'], rows: [['A list kept by hand', 'A few machines that never move', 'Wrong as soon as something moves'], ['DNS name', 'Anything that can look up a name', 'Programs that keep old answers'], ['Client-side: caller picks', 'No extra hop; caller can choose well', 'Every language needs the library'], ['Server-side: a balancer picks', 'Callers need only one address', 'An extra hop, and one more thing to keep up'], ['Service mesh: a proxy beside each program', 'Many services in many languages', 'A proxy per copy, and a control plane to run']] },
  },
}
export default lab
