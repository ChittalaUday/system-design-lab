import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// Hosts have 16 cores and 32 GB each. One tick is a second.
// Shop: a copy needs 1 GB and half a core to serve 100 pages a second. An autoscaler keeps 25% spare.
// Report: 80 workers in 4 groups of 2 GB. Each worker takes a whole core if it can get one. 1,200 core-seconds of work.
// Partner: 1 GB. A virtual machine adds 1 GB for its own operating system and takes 40 s to boot. A container adds no
// memory here and starts in 2 s; a plain program in 1 s. A report group in a virtual machine has one virtual core.
// Hosts share cores fairly: everyone gets the same slice until they have what they asked for.
// Plain programs use the library installed on the host. The shop needs version 3 and the report needs version 2.
const CORES = 16, MEM = 32, WORK = 1200, GROUP = 20, START = { plain: 1, box: 2, vm: 40 }
type C = { shop: string; report: string; partner: string; cap: number; hosts: number; rate: number }
type Kind = 'shop' | 'report' | 'partner'
interface Unit { k: Kind; h: number; at: number; iso: string }
interface S { t: number; lib: number; u: Unit[]; q: number[]; asked: number; served: number; lost: number; gone: number; short: number; left: number; began: number; took: number; cpu: number[]; hit: { h: number; n: number; at: number } | null; tries: number }
const gb = (k: Kind, iso: string) => (k === 'report' ? 2 : 1) + (iso === 'vm' ? 1 : 0)
const works = (s: S, u: Unit) => u.iso !== 'plain' || u.k === 'partner' || s.lib === (u.k === 'shop' ? 3 : 2)
const up = (s: S, k: Kind) => s.u.filter(u => u.k === k && u.h >= 0 && u.at <= s.t && works(s, u))
const wants = (c: C) => Math.max(2, Math.ceil((c.rate * 1.25) / 100))
const count = (s: S, k: Kind) => s.u.filter(u => u.k === k).length
const used = (s: S, h: number) => sum(s.u.filter(u => u.h === h).map(u => gb(u.k, u.iso)))
const capOf = (c: C, iso: string) => (iso === 'vm' ? 1 / GROUP : iso === 'box' ? c.cap : 1)

/** Match what runs to what's wanted, and put each new unit on the emptiest host with room. */
function arrange(s: S, c: C, ready = false) {
  if (s.hit && s.u.some(u => u.k === 'partner' && u.iso !== c.partner)) s.hit = null // moving it means rebuilding the host it was on
  s.u = s.u.filter(u => u.iso === c[u.k] && u.h < c.hosts && (u.k !== 'report' || s.left > 0))
  const add = (k: Kind, n: number) => { for (let i = 0; i < n; i++) s.u.push({ k, h: -1, at: 0, iso: c[k] }) }
  add('partner', 1 - count(s, 'partner')); if (s.left > 0) add('report', 4 - count(s, 'report'))
  const extra = count(s, 'shop') - wants(c)
  if (extra < 0) add('shop', -extra); else if (extra > 0 && s.t % 5 === 0) s.u.splice(s.u.findLastIndex(u => u.k === 'shop'), 1)
  for (const u of s.u) if (u.h < 0) {
    let best = -1
    for (let h = 0; h < c.hosts; h++) if (used(s, h) + gb(u.k, u.iso) <= MEM && (best < 0 || used(s, h) < used(s, best))) best = h
    if (best >= 0) { u.h = best; u.at = ready ? s.t : s.t + START[u.iso as 'vm'] }
  }
  s.short = s.u.filter(u => u.h < 0).length
}
/** The size of the equal slice each asker gets, given how many ask for how much. */
function slice(asks: [number, number][]) {
  let free = CORES, n = sum(asks.map(a => a[0]))
  for (const [k, want] of [...asks].sort((a, b) => a[1] - b[1])) { if (want * n >= free) return free / n; free -= k * want; n -= k }
  return 1
}
function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t; arrange(s, c)
  const shop = up(s, 'shop'), each = shop.length ? Math.min(0.5, (c.rate / shop.length / 100) * 0.5 + 0.02) : 0
  let room = 0, done = 0
  s.cpu = Array.from({ length: c.hosts }, (_, h) => {
    const a = shop.filter(u => u.h === h).length, g = up(s, 'report').filter(u => u.h === h), w = g.length * GROUP, cap = capOf(c, c.report)
    const L = slice([[a, 0.5], [w, cap]]), mine = Math.min(0.5, L)
    room += a * (mine / 0.5) * 100; done += w * Math.min(cap, L)
    return (a * Math.min(each, mine) + w * Math.min(cap, L)) / CORES
  })
  if (s.left > 0 && done) { s.left = Math.max(0, s.left - done); if (!s.left) s.took = t - s.began }
  s.asked = poisson(c.rate, rnd); s.q.push(s.asked); s.served = 0
  let k = Math.round(room)
  for (let i = 0; i < s.q.length && k > 0; i++) { const n = Math.min(k, s.q[i]); s.q[i] -= n; k -= n; s.served += n }
  s.lost = s.q.length > 3 ? s.q.shift()! : 0; s.gone += s.lost
}

const NAME = { plain: 'plain program', box: 'container', vm: 'virtual machine' }
function view(s: S, c: C): Scene {
  const n = up(s, 'shop').length, crash = s.u.some(u => u.k === 'shop' && !works(s, u)), done = 1 - s.left / WORK, on = s.left > 0
  const letter = { shop: 'S', report: 'R', partner: 'P' }, ink: Record<Kind, Tone> = { shop: 'info', report: 'warn', partner: 'ok' }
  const cells = (h: number): SCell[] => {
    const out: SCell[] = []
    for (const k of ['partner', 'report', 'shop'] as Kind[]) for (const u of s.u.filter(u => u.h === h && u.k === k)) {
      const ok = works(s, u), live = ok && u.at <= s.t, tone: Tone = !ok || s.hit?.h === h ? 'bad' : ink[k]
      if (u.iso === 'vm') out.push({ t: 'os', tone: 'dim' })
      for (let i = 0; i < gb(k, 'box'); i++) out.push({ t: ok ? letter[k] : 'x', tone, solid: live })
    }
    return [...out, ...Array(MEM - out.length).fill({})]
  }
  const big = c.hosts < 3, size = big ? 40 : 25, wide = big ? 352 : 234, foot = 150 + (c.hosts > 3 ? 150 : 0) + size * 4 + 28
  return {
    h: foot + 34,
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 52, name: 'Readers', sub: `${num(c.rate)} pages/s` },
      { id: 's', kind: 'shop', x: 270, y: 52, name: 'Shop', sub: crash ? 'crashing on start' : `${n} of ${wants(c)} copies up`, tone: crash || s.lost > 0 ? 'bad' : n < wants(c) ? 'warn' : 'ok' },
      { id: 'r', kind: 'doc', x: 450, y: 52, name: 'Yearly report', sub: on ? (s.u.some(u => u.k === 'report' && !works(s, u)) ? 'crashing on start' : `${Math.round(done * 100)}% done`) : s.took ? `took ${num(s.took)} s` : 'not running', tone: on ? 'warn' : 'dim' },
      { id: 'p', kind: 'laptop', x: 630, y: 52, name: 'Partner’s code', sub: s.hit ? (s.hit.h < 0 ? 'stayed inside' : `reads ${s.hit.n} others`) : NAME[c.partner as 'vm'], tone: s.hit ? (s.hit.h < 0 ? 'ok' : 'bad') : 'plain' },
    ],
    links: [{ from: 'u', to: 's', flow: clamp(s.served / 1000, 0.2, 3), tone: s.lost ? 'bad' : undefined, label: s.lost ? `${num(s.lost)}/s give up` : '' }],
    grids: Array.from({ length: c.hosts }, (_, h) => ({ id: 'h' + h, x: 24 + (h % 3) * wide, y: 150 + Math.floor(h / 3) * 150, cols: 8, size, title: `Host ${h + 1}, processor ${Math.round((s.cpu[h] ?? 0) * 100)}%`, cells: cells(h) })),
    texts: [{ id: 'key', x: 24, y: foot, t: 'Each square is 1 GB. S shop, R report, P partner, os a guest operating system.\nSolid squares are running, pale ones are starting, x can’t start.' }],
  }
}
const base: C = { shop: 'box', report: 'box', partner: 'box', cap: 1, hosts: 2, rate: 500 }
const isos = [{ value: 'plain', label: 'Plain program' }, { value: 'box', label: 'Container' }, { value: 'vm', label: 'Virtual machine' }]
const breakout = (s: S) => { const p = s.u.find(u => u.k === 'partner')!; s.tries++; s.hit = p.iso === 'vm' || p.h < 0 ? { h: -1, n: 0, at: s.t } : { h: p.h, n: s.u.filter(u => u.h === p.h && u.k !== 'partner').length, at: s.t } }
const calm = (s: S) => s.lost === 0 && up(s, 'shop').length > 0
const lab: Lab<S, C> = {
  dt: 1, ms: 110, cfg: base,
  controls: [
    { id: 'rate', label: 'Traffic', kind: 'number', min: 100, max: 4000, step: 100, unit: 'pages/s' },
    { id: 'hosts', label: 'Hosts', kind: 'number', min: 1, max: 6, note: '£200 a month each' },
    { id: 'shop', label: 'Run each shop copy as a', kind: 'choice', options: isos }, { id: 'report', label: 'Run the report as a', kind: 'choice', options: isos }, { id: 'partner', label: 'Run the partner’s code as a', kind: 'choice', options: isos },
    { id: 'cap', label: 'Most each report worker may use', kind: 'number', min: 0.05, max: 1, step: 0.05, unit: 'cores', note: '1 means no limit', when: c => c.report === 'box' },
  ],
  init: c => { const s: S = { t: 0, lib: 2, u: [], q: [], asked: 0, served: c.rate, lost: 0, gone: 0, short: 0, left: 0, began: 0, took: 0, cpu: [], hit: null, tries: 0 }; for (const k of ['shop'] as Kind[]) for (let i = 0; i < wants(c); i++) s.u.push({ k, h: -1, at: 0, iso: c[k] }); arrange(s, c, true); return s },
  step, view,
  actions: [
    { id: 'go', label: 'Start the yearly report', when: s => s.left <= 0, run: s => { s.left = WORK; s.began = s.t; s.took = 0 } },
    { id: 'lib', label: 'Swap the library on the hosts', when: (_s, c) => c.shop === 'plain' || c.report === 'plain', run: s => { s.lib = 5 - s.lib } },
    { id: 'attack', label: 'The partner’s code attacks its host', tone: 'bad', run: breakout },
  ],
  say: (s, c) => {
    const bad = s.u.find(u => !works(s, u))
    if (bad) return `The hosts have version ${s.lib} of the library, and the ${bad.k} needs version ${5 - s.lib}. It stops as soon as it starts.`
    if (s.short) return `${s.short} ${s.short === 1 ? 'copy has' : 'copies have'} nowhere to go. The hosts are out of memory.`
    if (s.hit && (s.t - s.hit.at < 8 || (s.hit.h >= 0 && !s.lost))) return s.hit.h < 0 ? 'The attack broke the guest’s kernel and found nothing else in there.' : `The partner’s code got into host ${s.hit.h + 1}’s kernel. It can read ${s.hit.n} other programs there.`
    const wait = s.u.filter(u => u.k === 'shop' && u.at > s.t)
    if (wait.length) return `${wait.length} shop ${wait.length === 1 ? 'copy is' : 'copies are'} starting. The slowest needs ${Math.max(...wait.map(u => u.at)) - s.t} more seconds.`
    if (s.lost) return s.left > 0 ? 'The report’s workers are taking processor time that the shop needs.' : 'The hosts have no processor time left to give.'
    return `Everyone is served. ${c.shop === 'vm' ? 'Half the shop’s memory goes to guest operating systems.' : 'All the programs on a host share its one kernel.'}`
  },
  readouts: (s, c) => { const os = s.u.filter(u => u.iso === 'vm' && u.h >= 0).length; return [
    { name: 'Pages lost', value: `${num(s.lost)}/s`, tone: s.lost ? 'bad' : 'ok' }, { name: 'Lost so far', value: num(s.gone) }, { name: 'A new shop copy takes', value: `${START[c.shop as 'vm']} s`, tone: c.shop === 'vm' ? 'warn' : 'plain' },
    { name: 'Memory for guest systems', value: `${os} GB` }, { name: 'Cost a month', value: `£${num(c.hosts * 200)}` },
  ] },
  charts: [
    { title: 'Pages a second', floor: 1000, series: [{ name: 'Asked for', get: s => s.asked }, { name: 'Served', get: s => s.served }] },
    { title: 'Shop copies', floor: 10, series: [{ name: 'Wanted', get: (_s, c) => wants(c) }, { name: 'Running', get: s => up(s, 'shop').length }] },
  ],
  missions: {
    explore: {
      title: 'Make it work in Rotterdam too', say: 'The new shop runs on Theo’s laptop, which has version 3 of a picture library. The hosts in Rotterdam have version 2, because the report needs it. **Swap the library** and see who’s unhappy then.',
      setup: { cfg: { shop: 'plain', report: 'plain', partner: 'vm', hosts: 1, rate: 400 }, script: [['do', 'go'], ['wait', 5]] },
      tasks: [{ text: 'Serve readers with the shop as a plain program', done: h => h.ever((s, c) => c.shop === 'plain' && s.served > 200) }, { text: 'Get the shop and the report running at the same time', done: h => h.ever(s => up(s, 'shop').length > 0 && up(s, 'report').length > 0) }, { text: 'Raise traffic to 800 and lose nobody for 10 seconds', done: h => h.held(10, (s, c) => c.rate >= 800 && calm(s)) }],
      hints: ['Swap the library with the button, then press play.', 'A container brings its own library, so the host’s version stops mattering.', 'Run the shop or the report as a container. Then move Traffic.'],
      learned: 'A plain program borrows whatever the host has. **A container image carries its own files**, so it runs the same way on a laptop and in Rotterdam.',
      solve: [['do', 'lib'], ['wait', 8], ['set', { shop: 'box', report: 'box' }], ['wait', 8], ['set', { cap: 0.1 }], ['set', { rate: 800 }], ['wait', 25]],
    },
    simulate: {
      title: 'Fit Christmas on fewer hosts', say: 'Traffic is **3,000 pages a second**, and each shop copy has its own virtual machine. That’s 38 copies and 38 operating systems. Hosts cost £200 a month. Serve everyone on as few as you can.',
      setup: { cfg: { shop: 'vm', partner: 'vm', hosts: 4, rate: 3000 }, script: [['wait', 3]] },
      tasks: [{ text: 'See a copy with nowhere to go', done: h => h.ever(s => s.short > 0) }, { text: 'Serve everyone for 20 seconds on 3 hosts', done: h => h.held(20, (s, c) => c.hosts === 3 && calm(s) && !s.short) || h.held(20, (s, c) => c.hosts <= 2 && calm(s) && !s.short) }, { text: 'Serve everyone for 20 seconds on 2 hosts', done: h => h.held(20, (s, c) => c.hosts <= 2 && calm(s) && !s.short) }],
      hints: ['Take hosts away one at a time and watch the squares.', 'Half the squares say os. Which way of running the shop doesn’t need them?', 'Containers need 1 GB a copy here, so 38 copies fit on 2 hosts.'],
      learned: 'Each virtual machine carries a whole operating system. Containers share the host’s, so more of the memory you pay for does your work.',
      solve: [['set', { hosts: 3 }], ['wait', 45], ['set', { hosts: 2 }], ['wait', 6], ['set', { shop: 'box' }], ['wait', 28]],
    },
    break: {
      title: 'Meet the neighbours', say: 'Three things go wrong when programs share machines. One neighbour is **greedy**, one is **slow to arrive**, and one is **nosy**. Cause all three.',
      setup: { cfg: { hosts: 2, rate: 3000 }, script: [['wait', 3]] },
      tasks: [{ text: 'Start the report and make the shop lose 300 pages a second', done: h => h.ever(s => s.left > 0 && s.lost >= 300 && up(s, 'shop').length >= 30) }, { text: 'Let the partner’s code read the shop’s memory', done: h => h.ever(s => !!s.hit && s.hit.h >= 0 && s.hit.n > 0) }, { text: 'With the shop in virtual machines, raise traffic from 500 to 3,000 and lose 20,000 pages', done: h => h.c.shop === 'vm' && h.c.rate >= 3000 && h.frames.some((f, i) => f.c.shop === 'vm' && f.c.rate <= 500 && calm(f.s) && h.s.gone - f.s.gone >= 20000 && i >= 0) }],
      hints: ['The report has 80 workers and no limit. Start it and press play.', 'A container shares the host’s kernel. Use the red button while the partner’s code is in one.', 'Set Traffic to 500 and the shop to Virtual machine, wait until readers are served again, then set Traffic to 3,000. Four hosts give them room.'],
      learned: 'A container is a **group of ordinary processes with a fence around it**. The fence needs limits to stop greed, and it shares one kernel with everyone inside. A virtual machine has a stronger wall and takes longer to build.',
      solve: [['do', 'go'], ['wait', 25], ['do', 'attack'], ['set', { rate: 500, hosts: 4 }], ['set', { shop: 'vm' }], ['wait', 50], ['set', { rate: 3000 }], ['wait', 35]],
    },
    fix: {
      title: 'Give each neighbour the right walls', say: 'The same evening, and only **2 hosts**. You could put everything in virtual machines, but the shop has to grow in seconds. Choose for each workload.',
      setup: { cfg: { hosts: 2, rate: 500 }, script: [['wait', 3]] },
      tasks: [{ text: 'Keep the partner’s attack inside its own walls', done: h => h.used('attack') > 0 && h.s.hit?.h === -1 }, { text: 'Take 3,000 pages a second while the report runs, and lose nobody for 15 seconds', done: h => h.held(15, (s, c) => c.rate >= 3000 && c.hosts <= 2 && s.left > 0 && up(s, 'report').length > 0 && calm(s)) }, { text: 'Finish a report within 4 minutes', done: h => h.ever((s, c) => s.took > 0 && s.took <= 240 && c.rate >= 3000 && c.hosts <= 2) }],
      hints: ['Which of the three would you be least willing to trust? Start there.', 'The shop has to start fast. The report has to be held back.', 'Partner in a virtual machine, shop and report in containers, and 0.1 cores for each report worker.'],
      learned: 'Isolation is a choice for each workload. Trust decides the wall, start time decides how fast you can grow, and **limits decide who gets hurt when somebody is greedy**.',
      solve: [['set', { partner: 'vm' }], ['set', { cap: 0.1 }], ['wait', 42], ['do', 'attack'], ['set', { rate: 3000 }], ['wait', 5], ['do', 'go'], ['wait', 160]],
    },
  },
  prove: {
    title: 'Plan the hosts for launch night', say: 'Traffic will jump from 500 to **3,000 pages a second** in one second. The yearly report runs at the same time and must finish within 4 minutes. A partner’s code will be on the same hosts. Budget: **£600 a month**.',
    start: { shop: 'vm', report: 'box', partner: 'box', cap: 1, hosts: 3, rate: 500 },
    hints: ['Take the workloads one at a time: how much do you trust it, and how fast must it start?', 'The report has a deadline, so a limit can be too tight as well as too loose.', 'The tests set the traffic themselves. You choose the walls, the limit and the hosts.'],
    checks: c0 => {
      const c = { ...c0, rate: 500 }, runs = [1, 2].map(seed => {
        const big = { ...c, rate: 3000 }, warm = run(lab, c, 5, [], seed).at(-1)!.s
        let s = structuredClone(warm), t = s.t; const rnd = () => 0.5, go = (n: number) => { const a = s.gone; let asked = 0; for (let i = 0; i < n; i++) { step(s, big, rnd, ++t); asked += s.asked } return (s.gone - a) / asked }
        const jump = go(60); go(30); s.left = WORK; s.began = t; const busy = go(240)
        breakout(s); return { jump, busy, took: s.took, hit: s.hit! }
      })
      const jump = Math.max(...runs.map(r => r.jump)), busy = Math.max(...runs.map(r => r.busy)), r = runs[0]
      return [
        { name: 'Traffic jumps', pass: jump < 0.03, got: `${num(jump * 100, 1)}% of pages lost in the first minute`, want: 'under 3%' },
        { name: 'The report runs', pass: busy < 0.01, got: `${num(busy * 100, 1)}% of pages lost`, want: 'under 1%' },
        { name: 'The report finishes', pass: r.took > 0 && r.took <= 240, got: r.took ? `Done in ${num(r.took)} seconds` : 'Not done after 240 seconds', want: 'within 240 seconds' },
        { name: 'The partner’s code attacks', pass: r.hit.h < 0, got: r.hit.h < 0 ? 'It stayed inside its virtual machine' : `It could read ${r.hit.n} other programs`, want: 'nothing else exposed' },
        { name: 'Cost', pass: c.hosts <= 3, got: `£${num(c.hosts * 200)} a month`, want: '£600 at most' },
      ]
    },
    answer: { shop: 'box', report: 'box', partner: 'vm', cap: 0.15, hosts: 3 },
    wrong: [{ shop: 'vm', report: 'vm', partner: 'vm', hosts: 6 }, { shop: 'box', report: 'box', partner: 'box', cap: 0.15, hosts: 3 }, { shop: 'box', report: 'box', partner: 'vm', cap: 1, hosts: 2 }, { shop: 'box', report: 'box', partner: 'vm', cap: 0.05, hosts: 3 }],
    questions: [
      { kind: 'number', ask: 'An app needs 512 MB. As a virtual machine it also needs 512 MB for a guest system. How many more copies fit on a 64 GB host if you use containers? (Ignore the host’s own needs.)', unit: 'copies', answer: 64, within: 0, right: 'Right. 64 virtual machines at 1 GB each, or 128 containers at half a gigabyte.', wrong: 'Work out both: 64 GB ÷ 1 GB, and 64 GB ÷ 0.5 GB. Then take the difference.' },
      { kind: 'choice', ask: 'A school lets pupils upload programs, and runs them on shared servers. What should sit between two pupils’ programs?', options: [{ text: 'A container each, with a memory limit', why: 'Limits stop greed. A hole in the shared kernel would still let one pupil reach the others.' }, { text: 'A small virtual machine each', right: true, why: 'Yes. Code from strangers deserves its own kernel. Light virtual machines make this affordable.' }, { text: 'A separate folder each', why: 'Folders keep files tidy. The programs still share a system, its users and its libraries.' }] },
      { kind: 'choice', ask: 'A container with a processor limit of half a core gets slow every afternoon, while its host is 30% busy. What’s the likely cause?', options: [{ text: 'Another container is using up the host', why: 'The host is 30% busy, so there’s plenty spare.' }, { text: 'The image is too large', why: 'Image size affects the first start on a host. It doesn’t slow the program down in the afternoon.' }, { text: 'It has reached its own limit and is being held back', right: true, why: 'Yes. A limit applies even when the host is idle. Raise it, or run more copies.' }] },
      { kind: 'choice', ask: 'Your team builds images on laptops with ARM processors. The servers use x86. What happens?', options: [{ text: 'It works, because containers run anywhere', why: 'An image carries files and libraries. It doesn’t carry a processor.' }, { text: 'It fails or needs emulation, so build for both', right: true, why: 'Yes. A container runs on the host’s kernel and processor. Registries can hold one image for each type.' }, { text: 'It works, more slowly', why: 'Only with an emulator in between. Without one, the program won’t start.' }] },
    ],
    model: 'The shop runs in containers, because a new copy must be ready in seconds. Each one carries its own libraries, so what we tested is what runs in Rotterdam.\n\nThe report also runs in containers, with **0.15 cores for each worker**. That takes about 100 seconds, well inside its 4 minutes, and leaves room for the shop.\n\nThe partner’s code gets a virtual machine. We didn’t write it, so it shouldn’t share a kernel with our orders. We pay 1 GB and a slower start for that.\n\nWe watch pages lost and how long a new copy takes to start.',
    checklist: ['Chooses for each workload, with a reason', 'Sets a limit and says what it costs', 'Says which code isn’t trusted', 'Says how fast the shop can grow'],
    compare: { head: ['Way to run it', 'Good for', 'Watch out for'], rows: [['Plain program', 'One program on one machine', 'It depends on whatever that machine has installed'], ['Container', 'Your own code, many copies, quick starts', 'One kernel for all; no limits unless you set them'], ['Virtual machine', 'Code you don’t trust; a different operating system', 'Memory for each guest, and a slower start'], ['Light virtual machine', 'Strangers’ code that must start fast', 'Fewer features, and you need hosts that allow it']] },
  },
}
export default lab
