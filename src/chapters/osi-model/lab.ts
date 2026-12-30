import { num, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// One fault is hidden somewhere between Theo's laptop and the shop. A probe uses some layers and not others, so its
// answer rules faults in or out. The lab never tells the learner more than the probes have: it keeps every fault that
// would have given exactly the answers seen so far. Times are seconds of Theo's evening: setting the probe up, plus waiting
// when nothing answers. Naming the wrong layer costs ten minutes of fixing something that works.
const FAULTS = [
  { id: 'cable', layer: 1, name: 'The office cable is damaged', short: 'Damaged cable', often: 5 },
  { id: 'vlan', layer: 2, name: 'The switch has the laptop on the wrong local network', short: 'Wrong local network', often: 10 },
  { id: 'route', layer: 3, name: 'The router has no route to the shop', short: 'Missing route', often: 10 },
  { id: 'port', layer: 4, name: 'A firewall drops traffic to port 443', short: 'Blocked port', often: 15 },
  { id: 'session', layer: 5, name: 'The shop forgets who is logged in', short: 'Lost logins', often: 10 },
  { id: 'cert', layer: 6, name: 'The certificate has expired', short: 'Expired certificate', often: 10 },
  { id: 'dns', layer: 7, name: 'The shop’s name points to an old, switched-off server', short: 'Name points elsewhere', often: 10 },
  { id: 'app', layer: 7, name: 'The shop’s program crashes on every page', short: 'Program error', often: 30 },
] as const
type F = (typeof FAULTS)[number]['id']
const LAYERS = ['', 'Physical', 'Data link', 'Network', 'Transport', 'Session', 'Presentation', 'Application']
const layerOf = (f: F) => FAULTS.find(x => x.id === f)!.layer
const low = (f: F) => f === 'cable' || f === 'vlan'
// [what it says, seconds spent waiting]
const PROBES: { id: string; name: string; set: number; uses: string; ask: (f: F, mute: boolean) => [string, number] }[] = [
  { id: 'light', name: 'Look at the cable’s light', set: 20, uses: 'layer 1', ask: f => f === 'cable' ? ['Dark', 0] : ['Lit', 0] },
  { id: 'router', name: 'Ping our own router', set: 10, uses: 'layers 1 to 3', ask: f => low(f) ? ['No reply', 5] : ['Reply', 0] },
  { id: 'ping', name: 'Ping the shop', set: 10, uses: 'layers 1 to 3', ask: (f, mute) => low(f) || f === 'route' || mute ? ['No reply', 5] : ['Reply', 0] },
  { id: 'trace', name: 'Trace the route', set: 25, uses: 'layers 1 to 3', ask: f => low(f) ? ['Not even one step', 10] : f === 'route' ? ['Stops at our router', 10] : ['Gets to the shop’s door', 5] },
  { id: 'port', name: 'Knock on port 443', set: 15, uses: 'layers 1 to 4', ask: f => layerOf(f) < 5 ? ['No answer', 10] : ['Open', 0] },
  { id: 'cert', name: 'Read the certificate', set: 20, uses: 'layers 1 to 6', ask: f => layerOf(f) < 5 ? ['No answer', 10] : f === 'cert' ? ['Expired', 0] : ['Valid', 0] },
  { id: 'name', name: 'Look the name up', set: 10, uses: 'one service, DNS', ask: f => low(f) ? ['No reply', 10] : f === 'dns' ? ['An old address', 0] : ['The right address', 0] },
  { id: 'page', name: 'Open the home page', set: 10, uses: 'all but the login', ask: f => f === 'cable' ? ['No connection', 0] : f === 'cert' ? ['Certificate warning', 0] : f === 'app' ? ['Error 500', 0] : f === 'session' ? ['It loads', 0] : ['Timed out', 60] },
  { id: 'login', name: 'Log in and see orders', set: 60, uses: 'everything', ask: f => f === 'cable' ? ['No connection', 0] : f === 'cert' ? ['Certificate warning', 0] : f === 'app' ? ['Error 500', 0] : f === 'session' ? ['“Please log in” again', 0] : ['Timed out', 60] },
]
const probe = (id: string) => PROBES.find(p => p.id === id)!
const WRONG = 600, AVERAGE = 55, WORST = 100
const CASES: Record<string, F[]> = { evening: ['port', 'cert', 'vlan'], muted: ['cert'], again: ['cert', 'port', 'route'] }
type C = { fault: string; trust: boolean; mute: boolean; quiz: string; book: boolean; p1: string; p2: string; p3: string; p4: string; p5: string }
interface E { p: string; say: string; secs: number; f: string; mute: boolean }
interface S { seen: E[]; i: number; secs: number; wrong: number; not: number[]; last: string; log: { f: string; probes: number }[] }
const truth = (s: S, c: C) => (c.quiz ? CASES[c.quiz][s.i] ?? null : c.fault) as F | null
const seen = (s: S, c: C) => s.seen.filter(e => e.f === truth(s, c) && e.mute === c.mute)
/** Every fault that fits the answers. If a silent ping isn't proof, "the shop ignores pings" is also a possible world. */
const fits = (ev: { p: string; say: string }[], trust: boolean) => FAULTS.filter(f => (trust ? [false] : [false, true]).some(m => ev.every(e => probe(e.p).ask(f.id, m)[0] === e.say)))
/** A layer Theo has already gone through by hand is ruled out as well. */
const left = (s: S, c: C) => fits(seen(s, c), c.trust).filter(f => !c.quiz || !s.not.includes(f.layer))
const mins = (n: number) => n < 60 ? `${n} s` : `${Math.floor(n / 60)} min ${n % 60 ? (n % 60) + ' s' : ''}`.trim()

/** Follow a written list of probes. Skip one when every fault still possible would answer it the same way. */
function follow(list: string[], trust: boolean, f: F, mute: boolean) {
  const ev: { p: string; say: string }[] = []; let secs = 0, may = fits(ev, trust)
  for (const p of list) {
    if (new Set(may.map(x => x.layer)).size < 2) break
    if (p === 'none' || ev.some(e => e.p === p) || new Set(may.flatMap(x => (trust ? [false] : [false, true]).map(m => probe(p).ask(x.id, m)[0]))).size < 2) continue
    const [say, wait] = probe(p).ask(f, mute); secs += probe(p).set + wait; ev.push({ p, say }); may = fits(ev, trust)
  }
  const layers = [...new Set(may.map(x => x.layer))]
  return { secs, used: ev.length, layer: layers.length === 1 ? layers[0] : null, may: may.map(x => x.id as F) }
}
const list = (c: C) => [c.p1, c.p2, c.p3, c.p4, c.p5]
const drill = (c: C, mute: boolean) => FAULTS.map(f => { const r = follow(list(c), c.trust, f.id, mute); return { f, ...r, ok: r.layer === f.layer, wrong: r.layer !== null && r.layer !== f.layer } })
const mean = (d: ReturnType<typeof drill>) => sum(d.map(r => r.secs * r.f.often)) / 100

function book(c: C): Scene {
  const d = drill(c, c.mute)
  return {
    tables: [{ id: 't', x: 40, y: 50, w: 640, title: `Your list, tried on every fault${c.mute ? ', with the shop ignoring pings' : ''}`, cols: ['Fault', 'Layer', 'Per 100', 'Probes', 'Time', 'The list says'], rows: d.map(r => [r.f.short, `${r.f.layer} ${LAYERS[r.f.layer]}`, r.f.often, r.used, mins(r.secs), r.ok ? 'Right' : r.wrong ? `Wrong: ${LAYERS[r.layer!]}` : r.may.length ? `One of ${r.may.length}` : 'Contradiction']), marks: Object.fromEntries(d.map((r, i) => [`${i},5`, (r.ok ? 'ok' : 'bad') as Tone])) }],
    bars: [{ id: 'b', x: 40, y: 300, w: 640, title: 'Seconds each fault takes', items: [...d].sort((a, b) => b.secs - a.secs).slice(0, 5).map(r => ({ name: r.f.short, v: r.secs, text: mins(r.secs), tone: r.secs > 150 ? 'warn' as Tone : 'info' as Tone })) }],
  }
}
function view(s: S, c: C): Scene {
  if (c.book) return book(c)
  const f = truth(s, c), ev = seen(s, c), may = left(s, c), live = new Set(may.map(x => x.layer)), one = live.size === 1
  const reach = (n: number) => !c.quiz && f ? (n === 0 ? !low(f) : n === 1 ? !low(f) && f !== 'route' : !low(f) && f !== 'route' && f !== 'port') : true
  const cells = ([7, 6, 5, 4, 3, 2, 1] as const).map(l => ({ t: `${l} ${LAYERS[l]}`, act: `name:${l}`, solid: one && live.has(l), tone: (!live.has(l) ? 'dim' : one ? 'bad' : ev.length ? 'warn' : 'plain') as Tone }))
  return {
    grids: [{ id: 'tower', x: 24, y: 50, cols: 1, wide: 190, size: 32, title: 'Where can the fault be?', cells }],
    texts: [{ id: 'k', x: 24, y: 292, t: !f ? 'Every case is closed.' : ev.length ? 'Dashed: ruled out.\nClick a layer to name it.' : 'Nothing ruled out yet.\nPick a probe.' }],
    tables: [{ id: 'probes', x: 240, y: 50, w: 462, title: 'Probes. Click one to run it.', act: 'probe', cols: ['Probe', 'Takes', 'It said'], rows: PROBES.map(p => { const e = ev.find(x => x.p === p.id); return [p.name, `${e ? e.secs : p.set} s`, e?.say ?? ''] }), marks: Object.fromEntries(PROBES.flatMap((p, i) => { const e = ev.find(x => x.p === p.id); return e ? [[`${i},2`, (/^(Lit|Reply|Open|Valid|The right|It loads|Gets)/.test(e.say) ? 'ok' : 'bad') as Tone]] : [] })) }],
    nodes: [{ id: 'l', kind: 'laptop', x: 80, y: 384, name: 'Theo' }, { id: 'r', kind: 'lb', x: 270, y: 384, name: 'Our router' }, { id: 'n', kind: 'cloud', x: 460, y: 384, name: 'Internet' }, { id: 'w', kind: 'shop', x: 640, y: 384, name: 'The shop', sub: c.mute ? 'ignores pings' : '', tone: !c.quiz && f && layerOf(f) > 4 ? 'bad' : 'plain' }],
    links: [{ from: 'l', to: 'r', cut: !reach(0), label: reach(0) ? '' : f === 'cable' ? 'damaged' : 'wrong network' }, { from: 'r', to: 'n', cut: reach(0) && !reach(1), label: reach(0) && !reach(1) ? 'no route' : '' }, { from: 'n', to: 'w', cut: reach(1) && !reach(2), label: reach(1) && !reach(2) ? 'port blocked' : '' }],
  }
}
const run = (s: S, c: C, id: string) => { const f = truth(s, c); if (!f || seen(s, c).some(e => e.p === id)) return; const [say, wait] = probe(id).ask(f, c.mute), secs = probe(id).set + wait; s.seen = [...seen(s, c), { p: id, say, secs, f, mute: c.mute }]; s.secs += secs; s.last = id }
const lab: Lab<S, C> = {
  still: true,
  cfg: { fault: 'cable', trust: true, mute: false, quiz: '', book: false, p1: 'light', p2: 'router', p3: 'ping', p4: 'port', p5: 'cert' },
  controls: [
    { id: 'fault', label: 'What’s broken', kind: 'choice', options: FAULTS.map(f => ({ value: f.id, label: f.name })), when: c => !c.quiz && !c.book },
    ...([1, 2, 3, 4, 5] as const).map(n => ({ id: 'p' + n, label: `Probe ${n}`, kind: 'choice' as const, options: [...PROBES.map(p => ({ value: p.id, label: p.name })), { value: 'none', label: 'Nothing' }], when: (c: C) => c.book })),
    { id: 'trust', label: 'Treat a silent ping as proof', kind: 'toggle', note: 'If no reply comes, rule out every layer above 3' },
    { id: 'mute', label: 'The shop ignores pings', kind: 'toggle', note: 'Some firewalls drop them on purpose', when: c => !c.quiz },
  ],
  init: () => ({ seen: [], i: 0, secs: 0, wrong: 0, not: [], last: '', log: [] }),
  actions: [
    { id: 'probe', label: 'Run a probe', hidden: true, run: (s, c, _r, a) => run(s, c, PROBES[+a]?.id ?? a) },
    { id: 'clear', label: 'Forget the answers', when: (s, c) => !c.book && seen(s, c).length > 0, run: s => { s.seen = [] } },
    { id: 'name', label: 'Name the layer', hidden: true, run: (s, c, _r, a) => { const f = truth(s, c); if (!f) return; if (layerOf(f) === +a) { s.last = 'right'; s.not = []; s.log = [...s.log, { f, probes: seen(s, c).length }]; if (c.quiz) { s.seen = []; s.i++ } } else { s.wrong++; s.secs += WRONG; s.not = [...s.not, +a]; s.last = 'wrong:' + a } } },
  ],
  view,
  say: (s, c) => {
    if (c.book) { const d = drill(c, c.mute), n = d.filter(r => r.ok).length; return n === 8 ? `The list names the right layer every time, in ${mins(Math.round(mean(d)))} on average.` : `The list names the right layer for ${n} of 8 faults.` }
    const f = truth(s, c), ev = seen(s, c), may = left(s, c), e = ev.at(-1), layers = [...new Set(may.map(x => x.layer))]
    if (s.last.startsWith('wrong')) return `Theo spent ten minutes on the ${LAYERS[+s.last.slice(6)].toLowerCase()} layer. It was fine all along.`
    if (s.last === 'right' && !e) return f ? `Right: ${FAULTS.find(x => x.id === s.log.at(-1)!.f)!.name.toLowerCase()}. Another call comes in.` : `Every case closed, in ${mins(s.secs)}.`
    if (s.last === 'right') return 'Right. That’s the layer.'
    if (!e) return c.quiz ? '“The site is down.” That’s all anybody has said.' : `${FAULTS.find(x => x.id === f)!.name}. Run some probes and see which ones notice.`
    if (!may.length) return 'These answers can’t all be true together. Something you took as proof wasn’t.'
    return `${probe(e.p).name}: “${e.say.replace(/[“”]/g, '')}”. ${layers.length === 1 ? `Only layer ${layers[0]} still fits.` : `It could still be layer ${layers.slice(0, -1).join(', ')} or ${layers.at(-1)}.`}`
  },
  readouts: (s, c) => {
    if (c.book) { const d = drill(c, c.mute); return [{ name: 'Right layer', value: `${d.filter(r => r.ok).length} of 8`, tone: d.every(r => r.ok) ? 'ok' : 'bad' }, { name: 'Average time', value: mins(Math.round(mean(d))) }, { name: 'Worst time', value: mins(Math.max(...d.map(r => r.secs))) }, { name: 'Wrong layer named', value: `${d.filter(r => r.wrong).length} of 8`, tone: d.some(r => r.wrong) ? 'bad' : 'ok' }] }
    const n = new Set(left(s, c).map(x => x.layer)).size
    return [{ name: 'Time spent', value: mins(s.secs) }, { name: 'Layers still possible', value: truth(s, c) ? String(n) : 'None', tone: !truth(s, c) || n === 1 ? 'ok' : n ? 'plain' : 'bad' }, { name: 'Wrong layers named', value: String(s.wrong), tone: s.wrong ? 'bad' : 'plain' }, ...(c.quiz ? [{ name: 'Cases closed', value: `${s.i} of ${CASES[c.quiz].length}` }] : [{ name: 'Probes run', value: String(seen(s, c).length) }])]
  },
  missions: {
    explore: {
      title: 'See what each probe can notice', say: 'You choose what’s broken here, so you can learn what each probe sees. **A probe only tests the layers it uses.** Try a few faults, from the bottom of the list to the top.',
      tasks: [{ text: 'Damage the cable and ping the shop', done: h => h.c.fault === 'cable' && seen(h.s, h.c).some(e => e.p === 'ping') }, { text: 'Find a fault where the ping gets a reply and the home page fails', done: h => h.ever((s, c) => { const e = seen(s, c); return e.some(x => x.p === 'ping' && x.say === 'Reply') && e.some(x => x.p === 'page' && x.say !== 'It loads') }) }, { text: 'Find a fault the home page doesn’t notice', done: h => h.ever((s, c) => seen(s, c).some(e => e.p === 'page' && e.say === 'It loads')) }],
      hints: ['Change what’s broken in the list on the right, then click probes in the table.', 'A ping never knocks on a port, never reads a certificate and never runs the shop’s program.', 'The home page needs no login. What if the shop forgets who’s logged in?'],
      learned: 'A probe that works clears every layer it used. A probe that fails says the fault is somewhere among them. It says nothing about the layers it never touched.',
      solve: [['do', 'probe', 'ping'], ['set', { fault: 'app' }], ['do', 'probe', 'ping'], ['do', 'probe', 'page'], ['set', { fault: 'session' }], ['do', 'probe', 'page']],
    },
    simulate: {
      title: 'Close three cases before the kettle boils', say: 'Now the fault is hidden. Three people ring, one after another, and all say “the site is down”. Run probes, then **click the layer** you blame. A wrong guess costs ten minutes.',
      setup: { cfg: { quiz: 'evening' } },
      tasks: [{ text: 'Name the right layer for the first case', done: h => h.s.i >= 1 }, { text: 'Close all three without a wrong guess', done: h => h.s.i >= 3 && h.s.wrong === 0 }, { text: 'Spend 4 minutes or less on all three', done: h => h.s.i >= 3 && h.s.secs <= 240 }],
      hints: ['Starting at the bottom and going up one layer at a time works, but it’s slow.', 'Start with a probe in the middle. Its answer rules out half the tower either way.', 'Knock on port 443 first. If it’s open, open the home page. If not, trace the route.'],
      learned: 'The best first probe is the one whose answer you can’t guess. If it splits what’s left in half, three probes are enough for eight faults.',
      solve: [['do', 'probe', 'port'], ['do', 'probe', 'trace'], ['do', 'name', '4'], ['do', 'probe', 'port'], ['do', 'probe', 'page'], ['do', 'name', '6'], ['do', 'probe', 'port'], ['do', 'probe', 'trace'], ['do', 'probe', 'light'], ['do', 'name', '2']],
    },
    break: {
      title: 'Blame the wrong layer', say: 'Last week’s firewall tidy-up made the shop **ignore pings**. Theo did it himself, and has forgotten. His notes say: ping the shop first, and if it’s silent, it’s the network. Follow his notes and see where they lead.',
      setup: { cfg: { quiz: 'muted', mute: true } },
      tasks: [{ text: 'Ping the shop and get no reply', done: h => seen(h.s, h.c).some(e => e.p === 'ping' && e.say === 'No reply') }, { text: 'Rule out the layer that’s really at fault', done: h => h.ever((s, c) => { const f = truth(s, c); return !!f && seen(s, c).length > 0 && !left(s, c).some(x => x.layer === layerOf(f)) }) }, { text: 'Spend ten minutes on the wrong layer', done: h => h.s.wrong > 0 }],
      hints: ['Ping the shop, then ping your own router.', 'Look at the tower: only one layer seems possible now.', 'Click layer 3, Network. It’s the honest conclusion from Theo’s notes.'],
      learned: '**A reply is proof. Silence isn’t.** No reply can mean that the path is broken, or that the other end was told not to answer. Here the certificate had expired, and the ping never came near it.',
      solve: [['do', 'probe', 'ping'], ['do', 'probe', 'router'], ['do', 'name', '3']],
    },
    fix: {
      title: 'Find it with honest evidence', say: 'The shop still ignores pings, and three calls come in. Stop treating silence as proof, then close all three without a wrong guess. **Which probe can replace the ping?**',
      setup: { cfg: { quiz: 'again', mute: true } },
      tasks: [{ text: 'Stop treating a silent ping as proof', done: h => !h.c.trust }, { text: 'Close all three cases without a wrong guess', done: h => h.s.i >= 3 && h.s.wrong === 0 }, { text: 'Spend 4 minutes or less', done: h => h.s.i >= 3 && h.s.wrong === 0 && h.s.secs <= 240 }],
      hints: ['Turn the setting off. The tower then keeps every layer that a silent ping can’t clear.', 'You need a probe that uses layer 3 and doesn’t depend on the shop’s manners. Routers along the way answer too.', 'Knock on the port first. If it’s closed, trace the route. If it’s open, open the home page.'],
      learned: 'Prefer probes that use the thing readers use. A real page request, or a knock on the real port, can’t be fooled by a rule about pings.',
      solve: [['set', { trust: false }], ['do', 'probe', 'port'], ['do', 'probe', 'page'], ['do', 'name', '6'], ['do', 'probe', 'port'], ['do', 'probe', 'trace'], ['do', 'name', '4'], ['do', 'probe', 'port'], ['do', 'probe', 'trace'], ['do', 'name', '3']],
    },
  },
  prove: {
    title: 'Write the list for whoever is on call', say: 'Write five probes, in order. Whoever is on call runs them from the top, **skips any that can’t tell them something new**, and stops when one layer is left. It must work for all eight faults, whether or not the shop answers pings.',
    start: { book: true, mute: false, trust: true }, hints: ['The bottom-up list never opens a page, so it can’t see most of what goes wrong.', 'Opening a page takes 10 seconds when something answers and over a minute when nothing does. Do it once you know the port is open.', 'Start by knocking on the port. Then: which probe splits the lower layers, and which splits the upper ones?'],
    checks: c => {
      const a = drill(c, false), b = drill(c, true), all = [...a, ...b], bad = all.filter(r => !r.ok), wrong = all.filter(r => r.wrong), m = Math.max(mean(a), mean(b)), worst = all.reduce((x, y) => y.secs > x.secs ? y : x)
      const names = (d: typeof all) => [...new Set(d.map(r => r.f.short.toLowerCase()))].join(', ')
      return [
        { name: 'Finds every fault', pass: !bad.length, got: bad.length ? `It can’t settle: ${names(bad)}` : 'All eight, with and without pings', want: 'the right layer every time' },
        { name: 'Never blames a healthy layer', pass: !wrong.length, got: wrong.length ? `It blames the wrong layer for: ${names(wrong)}` : 'No wrong layer named', want: 'no wrong answers' },
        { name: 'Average time', pass: m <= AVERAGE, got: `${num(m)} seconds, weighted by how often each fault happens`, want: `${AVERAGE} seconds at most` },
        { name: 'Worst case', pass: worst.secs <= WORST, got: `${mins(worst.secs)}, for: ${worst.f.short.toLowerCase()}`, want: `${mins(WORST)} at most` },
      ]
    },
    answer: { trust: false, p1: 'port', p2: 'trace', p3: 'light', p4: 'name', p5: 'page' }, wrong: [{ p1: 'light', p2: 'router', p3: 'ping', p4: 'port', p5: 'page' }, { p1: 'ping', p2: 'port', p3: 'page', p4: 'name', p5: 'login' }, { trust: false, p1: 'page', p2: 'trace', p3: 'name', p4: 'light', p5: 'none' }, { trust: false, p1: 'login', p2: 'trace', p3: 'name', p4: 'light', p5: 'none' }],
    questions: [
      { kind: 'choice', ask: 'A partner’s server answers pings. Your program’s connection to its port 5432 times out. Where do you look?', options: [{ text: 'At layer 4 or above: a firewall, or nothing listening', right: true, why: 'Yes. The ping’s reply cleared layers 1 to 3 in one go.' }, { text: 'At the cable and the switch', why: 'A ping needs both of them, and it came back.' }, { text: 'At the certificate', why: 'Nobody has got far enough to be shown one. The connection comes first.' }] },
      { kind: 'number', ask: 'Sixteen parts lie in a line, one is broken, and a test in any place tells you which side it’s on. How many tests do you need at most?', unit: 'tests', answer: 4, within: 0, right: 'Right. Each test halves what’s left: 16, 8, 4, 2, 1.', wrong: 'Test in the middle each time and count how often you can halve 16.' },
      { kind: 'choice', ask: 'A load balancer sends requests for /covers to one group of servers and /checkout to another. What must it be able to read?', options: [{ text: 'IP addresses, so it’s working at layer 3', why: 'The address is the same for both. The path is inside the request.' }, { text: 'Port numbers, so it’s working at layer 4', why: 'Both requests arrive on port 443.' }, { text: 'The web request itself, so it’s working at layer 7', right: true, why: 'Yes. The path is part of HTTP. It also means the balancer has to decrypt the traffic to see it.' }] },
      { kind: 'order', ask: 'A page leaves the server. Put the wrapping in order, from first to last.', items: ['HTTP writes the response', 'TLS encrypts it', 'TCP adds port numbers and sequence numbers', 'IP adds the addresses', 'Ethernet adds the next machine’s hardware address'], right: 'Right. The reader’s computer unwraps it in the opposite order.', wrong: 'Each layer wraps what the one above hands down. Start with the page and end at the wire.' },
    ],
    model: 'On call, we knock on port 443 first. It takes 15 seconds and splits the tower in two.\n\nIf it’s silent, we trace the route, which tells the network from the firewall, and then look at the cable. If it’s open, we look the name up and open the home page, and read the exact error.\n\nThe page comes late on purpose. When nothing answers, a browser waits a whole minute to tell you so.\n\nWe don’t use ping as proof that something is broken. **A reply clears three layers; silence clears nothing.**\n\n**What we accept:** lost logins are found by elimination. If the page loads and people still complain, it’s that.',
    checklist: ['Starts with a probe that splits the layers', 'Says what each answer rules out', 'Doesn’t treat silence as proof', 'Leaves slow probes until they can’t be slow'],
    compare: { head: ['Way of searching', 'Good for', 'Watch out for'], rows: [['Bottom up', 'New cabling, a whole office offline', 'Many steps before the common faults'], ['Top down', 'Faults with a clear error message', 'Long waits when the fault is low down'], ['Start in the middle', 'When you know nothing', 'You need to know what each probe uses']] },
  },
}
export default lab
