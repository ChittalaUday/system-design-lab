import type { Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// One day at a time. The public certificate and the ones used inside each have an issue day and an end day.
// By hand: only the public one gets renewed, and only when somebody remembers. The robot renews each one when a third of
// its life is left, every day until it succeeds. A server keeps using the old file until it's reloaded.
// `shake` plays one connection. A caller checks four things: a chain to an authority it trusts, the name, the dates and
// proof that the server holds the private key. Browsers can often find a missing middle certificate; the warehouse app can't.
// The warehouse app speaks TLS 1.2 and older. The old program speaks only TLS 1.0.
type C = { who: string; renew: string; life: number; chain: boolean; min: string; skip: boolean; inside: string }
interface Msg { from: number; to: number; label: string; why: string; tone?: Tone }
interface S { day: number; file: number; used: number; inside: number; good: number; dark: number; renewed: number[]; pick: number; at: string; hand: number }
const WHO: Record<string, { name: string; to: string; max: number }> = {
  reader: { name: 'Reader', to: 'Shop', max: 1.3 }, app: { name: 'Warehouse app', to: 'Shop', max: 1.2 }, old: { name: 'Old program', to: 'Shop', max: 1.0 },
  middle: { name: 'Warehouse app', to: 'Shop', max: 1.2 }, inside: { name: 'Shop', to: 'Orders', max: 1.3 }, intruder: { name: 'Intruder', to: 'Orders', max: 1.3 },
}
const key = (c: C) => JSON.stringify(c)
const alive = (s: S, until: number) => s.day < until
const insideUntil = (s: S, c: C) => s.inside || s.day + c.life
type Mark = 'yes' | 'no' | 'skipped' | 'not needed'

export function shake(s: S, c: C, who = c.who) {
  const w = WHO[who], msgs: Msg[] = [], say = (from: number, to: number, label: string, why: string, tone?: Tone) => { msgs.push({ from, to, label, why, tone }) }
  const priv = who === 'inside' || who === 'intruder', mid = who === 'middle', out = { msgs, ok: false, rounds: 0, version: '', leak: '', checks: { chain: 'yes', name: 'yes', dates: 'yes', key: 'yes', caller: 'not needed' } as Record<string, Mark> }
  if (priv && c.inside === 'plain') {
    say(0, 1, 'show me the orders', 'There’s no TLS here. Anyone on this network can read the question and the answer.', 'warn')
    say(1, 0, 'orders and addresses', who === 'intruder' ? 'Orders answers whoever asks. It never checks who is calling.' : 'It works, and it travels in the open.', who === 'intruder' ? 'bad' : 'warn')
    out.checks = { chain: 'skipped', name: 'skipped', dates: 'skipped', key: 'skipped', caller: 'skipped' }; out.ok = true; if (who === 'intruder') out.leak = 'every order'; return out
  }
  const old = who === 'old', version = Math.min(1.3, w.max), min = priv ? 1.3 : +c.min, S = mid ? 2 : 1
  say(0, 1, old ? 'hello, TLS 1.0 only' : version === 1.3 ? 'hello, key share' : 'hello, TLS 1.2', version === 1.3 ? 'The caller lists what it can speak and sends half of a key exchange, guessing which kind the server likes.' : 'The caller lists what it can speak.')
  if (version < min) { say(1, 0, 'refused: too old', `The server speaks nothing older than TLS ${c.min}.`, 'ok'); out.checks = { chain: 'skipped', name: 'skipped', dates: 'skipped', key: 'skipped', caller: 'skipped' }; return out }
  out.version = version.toFixed(1)
  // What the caller is shown, and by whom.
  const until = priv ? insideUntil(s, c) : s.used, middle = priv || c.chain || who === 'reader'
  out.checks.chain = mid ? 'no' : middle ? 'yes' : 'no'; out.checks.name = 'yes'; out.checks.dates = mid || alive(s, until) ? 'yes' : 'no'
  const want = priv && c.inside === 'mtls'
  if (version === 1.3) {
    say(1, 0, 'hello, key share', 'The server sends its half. Both sides can now work out the same secret, and everything after this is encrypted.', 'info')
    if (want) say(1, 0, 'and who are you?', 'Mutual TLS: the server asks the caller for a certificate too.', 'info')
    say(1, 0, c.chain || priv ? 'certificate, middle' : 'certificate alone', c.chain || priv ? 'The server’s own certificate, and the middle one that links it to a root.' : 'The middle certificate is missing. This caller has met it before and fills the gap itself.')
    say(1, 0, 'proof of key', 'The server signs this conversation with its private key. A copied certificate is no use without that key.', 'info')
    out.rounds = 1
  } else {
    say(1, 0, mid ? 'fake certificate' : c.chain ? 'certificate, middle' : 'certificate alone', mid ? 'The attacker answers in the shop’s place, with a certificate they signed themselves.' : c.chain ? 'In TLS 1.2 the certificate crosses the network unencrypted.' : 'The middle certificate is missing, and this app doesn’t go looking for it.', mid ? 'bad' : undefined)
    say(1, 0, 'signed key share', mid ? 'Half of a key exchange, signed with the attacker’s own key. It matches the made-up certificate perfectly.' : 'The server’s half of the key exchange, signed with its private key.', mid ? 'bad' : 'info')
    out.rounds = 2
  }
  const ignores = c.skip && (who === 'app' || mid), failed = out.checks.chain === 'no' ? 'unknown issuer' : out.checks.dates === 'no' ? 'expired' : ''
  if (failed && !ignores) { say(0, 1, `stops: ${failed}`, failed === 'expired' ? 'The certificate’s last day has passed. The caller can’t tell a forgotten renewal from a stolen old certificate, so it stops.' : mid ? 'Nobody the app trusts has signed this certificate, so it hangs up before saying anything.' : 'The app can’t link this certificate to a root it trusts.', mid ? 'ok' : 'bad'); return out }
  if (ignores) out.checks = { chain: 'skipped', name: 'skipped', dates: 'skipped', key: 'skipped', caller: 'not needed' }
  if (want) {
    if (who === 'intruder') { out.checks.caller = 'no'; say(0, 1, 'no certificate', 'The intruder has none, and can’t make one that our own authority has signed.'); say(1, 0, 'refused', 'Orders only talks to callers it can identify.', 'ok'); return out }
    out.checks.caller = 'yes'; say(0, 1, 'certificate, proof', 'The shop shows its own certificate and proves it holds the key.', 'info')
  }
  if (version < 1.3) { say(0, 1, 'keys, finished', 'The caller’s half. That’s a second round trip before anything useful is sent.'); say(1, 0, 'finished', 'Both sides confirm that nobody changed the conversation.') }
  say(0, 1, version === 1.3 && !want ? 'finished, my request' : 'my request', 'Encrypted, so the network in between sees only sizes and times.', mid ? 'bad' : 'ok')
  if (mid) { say(1, S, 'the same request', 'The attacker reads it, then sends it to the real shop over a connection of their own.', 'bad'); say(S, 1, 'the answer', 'The shop sees an ordinary caller.') }
  say(1, 0, 'the answer', mid ? 'The app is happy. The attacker has read everything.' : who === 'intruder' ? 'The line is encrypted, and Orders has still told a stranger everything.' : `Done, with ${out.rounds} round trip${out.rounds > 1 ? 's' : ''} before the request.`, mid || who === 'intruder' ? 'bad' : 'ok')
  out.ok = true
  if (mid) out.leak = 'every label and address'; if (who === 'intruder') out.leak = 'every order'
  return out
}
/** One day passes. `away` is true when the certificate authority can't be reached. */
function pass(s: S, c: C, away = false) {
  s.day++
  const due = (until: number) => c.renew !== 'hand' && !away && until - s.day <= c.life / 3
  if (due(s.file)) { s.file = s.day + c.life; s.renewed = [...s.renewed, s.day].filter(d => d > s.day - 365) }
  if (c.renew === 'full') s.used = s.file
  if (c.inside === 'plain') s.inside = 0; else { if (!s.inside) s.inside = s.day - 1 + c.life; if (due(s.inside)) s.inside = s.day + c.life }
  if (alive(s, s.used) && (!s.inside || alive(s, s.inside))) s.good++; else { s.good = 0; s.dark++ }
}
const days = (n: number) => n > 0 ? `${n} day${n === 1 ? '' : 's'} left` : n === 0 ? 'ended today' : `ended ${-n} day${n === -1 ? '' : 's'} ago`

function view(s: S, c: C): Scene {
  const r = shake(s, c), w = WHO[c.who], mid = c.who === 'middle', priv = c.who === 'inside' || c.who === 'intruder', row = (k: string) => r.checks[k]
  const mark = Object.fromEntries(['chain', 'name', 'dates', 'key', 'caller'].flatMap((k, i): [number, Tone][] => row(k) === 'no' ? [[i, 'bad']] : row(k) === 'yes' ? [[i, 'ok']] : row(k) === 'skipped' ? [[i, 'warn']] : [])) as Record<string, Tone>
  const ends = (priv ? insideUntil(s, c) : s.used) - s.day, stale = s.file !== s.used
  return {
    h: 520,
    lanes: [{ id: 'l', x: 6, y: 12, w: 430, h: 352, span: 10, actors: mid ? [w.name, 'Attacker', w.to] : [w.name, w.to], msgs: r.msgs.map((m, i) => ({ from: m.from, to: m.to, label: m.label, tone: m.tone, t0: i + 0.35, t1: i + 0.85, act: `msg:${i}` })) }],
    tables: [{ id: 'checks', x: 446, y: 44, w: 256, title: 'What the caller checked', cols: ['Check', 'Passed?'], rows: [['Chain to a root', row('chain')], ['Right name', row('name')], ['In date', row('dates')], ['Holds the key', row('key')], ['Caller’s own', row('caller')]], marks: mark }],
    texts: [
      { id: 'res', x: 446, y: 214, t: r.leak ? 'Read by a stranger' : r.ok ? 'Connected' : 'Refused', size: 'lg', tone: r.leak ? 'bad' : r.ok ? 'ok' : mid || c.who === 'intruder' || c.who === 'old' ? 'ok' : 'bad' },
      { id: 'ver', x: 446, y: 240, t: r.version ? `TLS ${r.version}, ${r.rounds} round trip${r.rounds > 1 ? 's' : ''} first` : priv && c.inside === 'plain' ? 'No encryption at all' : 'No connection' },
      { id: 'day', x: 446, y: 300, t: `Day ${s.day}`, size: 'md' }, { id: 'open', x: 446, y: 322, t: s.dark ? `${s.dark} day${s.dark === 1 ? '' : 's'} closed so far` : 'Open every day so far', tone: s.dark ? 'bad' : 'dim' },
    ],
    nodes: [
      { id: 'root', kind: 'lock', x: 90, y: 442, name: 'Root', sub: priv ? 'Inkwell’s own' : 'built into phones', tone: 'ok' }, { id: 'mid', kind: 'doc', x: 280, y: 442, name: 'Middle', sub: c.chain || priv ? 'sent along' : 'left out', tone: c.chain || priv ? 'plain' : 'bad' },
      { id: 'cert', kind: 'doc', x: 470, y: 442, name: priv ? 'Orders’ certificate' : 'Shop’s certificate', sub: priv && c.inside === 'plain' ? 'doesn’t exist' : days(ends), tone: priv && c.inside === 'plain' ? 'dim' : ends <= 0 ? 'bad' : ends <= 14 ? 'warn' : 'ok' },
      ...(stale && !priv ? [{ id: 'file', kind: 'disk' as const, x: 640, y: 442, name: 'New file', sub: 'not in use yet', tone: 'warn' as Tone }] : []),
      ...(c.inside !== 'plain' && !priv && !stale ? [{ id: 'in', kind: 'doc' as const, x: 640, y: 442, name: 'Used inside', sub: days(insideUntil(s, c) - s.day), tone: (insideUntil(s, c) - s.day <= 0 ? 'bad' : 'plain') as Tone }] : []),
    ],
    links: [{ from: 'root', to: 'mid', arrow: true, label: 'signs' }, { from: 'mid', to: 'cert', arrow: true, label: 'signs', cut: false, tone: c.chain || priv ? 'dim' : 'bad' }],
  }
}
const is = (h: { ever: (ok: (s: S, c: C) => boolean) => boolean }, who: string, ok: boolean, more: (s: S, c: C) => boolean = () => true) => h.ever((s, c) => c.who === who && shake(s, c).ok === ok && more(s, c))
const base: C = { who: 'reader', renew: 'hand', life: 90, chain: true, min: '1.2', skip: false, inside: 'plain' }
const start = (left: number): S => ({ day: 0, file: left, used: left, inside: 0, good: 0, dark: 0, renewed: [], pick: -1, at: '', hand: 0 })
const lab: Lab<S, C> = {
  still: true, cfg: base,
  controls: [
    { id: 'who', label: 'Who is calling', kind: 'choice', options: [{ value: 'reader', label: 'A reader’s phone' }, { value: 'app', label: 'The warehouse app' }, { value: 'middle', label: 'The app, with an attacker between' }, { value: 'old', label: 'A very old program' }, { value: 'inside', label: 'The shop, calling Orders' }, { value: 'intruder', label: 'An intruder, calling Orders' }] },
    { id: 'chain', label: 'Send the middle certificate', kind: 'toggle' },
    { id: 'skip', label: 'Let the warehouse app skip the checks', kind: 'toggle' },
    { id: 'min', label: 'Oldest version allowed', kind: 'choice', options: [{ value: '1.0', label: 'TLS 1.0' }, { value: '1.2', label: 'TLS 1.2' }, { value: '1.3', label: 'TLS 1.3' }] },
    { id: 'renew', label: 'Certificates are renewed', kind: 'choice', options: [{ value: 'hand', label: 'By hand, when remembered' }, { value: 'file', label: 'By a robot' }, { value: 'full', label: 'By a robot that reloads the server' }] },
    { id: 'life', label: 'A new one lasts', kind: 'number', min: 10, max: 200, unit: 'days', note: 'The robot renews with a third of that left' },
    { id: 'inside', label: 'Between the shop and Orders', kind: 'choice', options: [{ value: 'plain', label: 'Nothing' }, { value: 'tls', label: 'TLS' }, { value: 'mtls', label: 'Mutual TLS' }] },
  ],
  init: () => start(60),
  actions: [
    { id: 'week', label: 'A week passes', run: (s, c) => { for (let i = 0; i < 7; i++) pass(s, c); s.pick = -1 } }, { id: 'quarter', label: 'Three months pass', run: (s, c) => { for (let i = 0; i < 91; i++) pass(s, c); s.pick = -1 } },
    { id: 'hand', label: 'Renew the shop’s by hand', run: (s, c) => { s.file = s.used = s.day + c.life; s.renewed = [...s.renewed, s.day]; s.hand++; s.pick = -1 } },
    { id: 'end', label: 'Jump to Sunday', hidden: true, run: s => { s.file = s.used = 2 } },
    { id: 'msg', label: 'Read a message', hidden: true, run: (s, c, _r, a) => { s.pick = +a; s.at = key(c) } },
  ],
  view,
  say: (s, c) => { const r = shake(s, c), m = s.at === key(c) ? r.msgs[s.pick] : undefined; return m ? m.why : s.file !== s.used && !alive(s, s.used) ? 'The robot fetched a new certificate. The server is still using the old file, because nothing told it to reload.' : r.msgs.at(-1)!.why },
  readouts: (s, c) => { const r = shake(s, c), life = s.used - s.day; return [
    { name: 'Shop’s certificate', value: days(life), tone: life <= 0 ? 'bad' : life <= 14 ? 'warn' : 'ok' }, { name: 'Open in a row', value: `${s.good} day${s.good === 1 ? '' : 's'}` }, { name: 'Renewed in the last year', value: String(s.renewed.length) }, { name: 'A stranger can read', value: r.leak || 'nothing', tone: r.leak ? 'bad' : 'plain' },
  ] },
  missions: {
    explore: {
      title: 'Listen to a handshake', say: 'Before a page loads, the phone and the shop agree on a key, and the shop **proves who it is**. Click any message to read what it’s for. Then change who’s calling and take a piece away.',
      tasks: [{ text: 'Click the message where the shop proves it holds its private key', done: h => h.used('msg') > 0 && h.ever((s, c) => /proof of key|signed key/.test(shake(s, c).msgs[s.pick]?.label ?? '')) }, { text: 'Leave out the middle certificate, and find a caller who can’t connect', done: h => is(h, 'app', false, (_s, c) => !c.chain && !c.skip) }, { text: 'Find a caller who still can without it', done: h => is(h, 'reader', true, (_s, c) => !c.chain) }],
      hints: ['It comes after the certificate. Showing a certificate isn’t proof, because certificates are public.', 'Turn off Send the middle certificate, then change Who is calling.', 'Phones and browsers often remember the middle certificate from other sites. The warehouse app doesn’t.'],
      learned: 'A certificate says “this key belongs to this name”, and an authority signs it. The caller follows signatures up to a root it already trusts. **“It works in my browser” doesn’t prove the chain is complete.**',
      solve: [['do', 'msg', '1'], ['do', 'msg', '3'], ['set', { chain: false }], ['set', { who: 'app' }], ['set', { chain: true }]],
    },
    simulate: {
      title: 'Never be caught by a date again', say: 'Somebody has to renew the certificate, for ever. A short life limits the harm if the key is stolen, because **a stolen certificate works until it ends**. A long one means fewer renewals. Find a routine that runs by itself.',
      setup: { cfg: { life: 200 } },
      tasks: [{ text: 'Forget about it until it ends', done: h => h.ever(s => !alive(s, s.used)) }, { text: 'Stay open for a whole year without touching anything', done: h => h.s.good >= 365 && h.c.renew !== 'hand' }, { text: 'Do that with certificates of 60 days or less, and no more than 15 renewals in the year', done: h => h.s.good >= 365 && h.c.renew !== 'hand' && h.c.life <= 60 && h.s.used - h.s.day <= 60 && h.s.renewed.length <= 15 }],
      hints: ['Let three months pass with renewal by hand.', 'A robot that only fetches the file isn’t enough. Watch what the server uses.', 'With a third of the life left as a margin, a 45-day certificate is renewed about every 30 days.'],
      learned: 'Short certificates are only bearable when nobody has to remember them. **Renewing is two jobs**: get the new file, and make the server use it.',
      solve: [['do', 'quarter'], ['set', { renew: 'file' }], ['do', 'week'], ['set', { renew: 'full' }], ['set', { life: 45 }], ['do', 'quarter'], ['do', 'quarter'], ['do', 'quarter'], ['do', 'quarter'], ['do', 'quarter'], ['do', 'quarter']],
    },
    break: {
      title: 'Sunday, one in the morning', say: 'It’s Friday, and the certificate ends on Sunday at 01:00. Nobody has noticed. **Let the week go by**, then make the quick repair that people reach for at two in the morning. Look at what it opens.',
      setup: { script: [['do', 'end']] },
      tasks: [{ text: 'Turn a reader away with an expired certificate', done: h => is(h, 'reader', false, s => s.day > 0) }, { text: 'Get the warehouse app working without a new certificate', done: h => is(h, 'app', true, s => !alive(s, s.used)) }, { text: 'Read the warehouse’s orders from the middle', done: h => is(h, 'middle', true) }],
      hints: ['Press A week passes.', 'The app complains about a check. There’s a setting that stops it checking.', 'Now choose the caller with an attacker between.'],
      learned: 'Skipping the checks makes the error go away by making **every certificate acceptable**, including the attacker’s. The connection is still encrypted. It’s encrypted to the wrong person.',
      solve: [['do', 'week'], ['set', { who: 'app' }], ['set', { skip: true }], ['do', 'msg', '2'], ['set', { who: 'middle' }], ['do', 'msg', '6']],
    },
    fix: {
      title: 'Repair it properly', say: 'It’s Monday. The certificate has ended and the app skips its checks. Put both right, so that it can’t happen again. Then look inside: **Orders answers anyone** on the internal network.',
      setup: { cfg: { skip: true }, script: [['do', 'end'], ['do', 'week']] },
      tasks: [{ text: 'Connect the warehouse app with every check on', done: h => is(h, 'app', true, (_s, c) => !c.skip) }, { text: 'Hang up on the attacker in the middle', done: h => is(h, 'middle', false) }, { text: 'Stay open for 180 days in a row without renewing by hand again', done: h => h.s.good >= 180 && h.c.renew === 'full' }, { text: 'Have Orders refuse the intruder and still answer the shop', done: h => is(h, 'intruder', false) && is(h, 'inside', true, (_s, c) => c.inside === 'mtls') }],
      hints: ['Renew first. With a good certificate there’s no reason to skip anything.', 'Choose the robot that reloads the server, then let six months pass.', 'Plain TLS proves who Orders is. It says nothing about the caller. Which setting does both?'],
      learned: 'TLS proves the server to the caller. **Mutual TLS also proves the caller to the server**, so being on the network is no longer enough. Its price is a certificate for every service, and a robot that never sleeps.',
      solve: [['do', 'hand'], ['set', { skip: false }], ['set', { who: 'app' }], ['set', { who: 'middle' }], ['set', { renew: 'full' }], ['set', { life: 45 }], ['do', 'quarter'], ['do', 'quarter'], ['set', { who: 'intruder' }], ['set', { inside: 'tls' }], ['set', { inside: 'mtls' }], ['set', { who: 'inside' }]],
    },
  },
  prove: {
    title: 'Set the certificate rules', say: 'Choose settings that will run for a year without you. The tests include **ten days when the certificate authority can’t be reached**, starting on the day a renewal is due. They also steal a key, sit in the middle and call Orders from the inside.',
    start: { who: 'app', renew: 'hand', life: 200, chain: false, min: '1.0', skip: true, inside: 'plain' },
    hints: ['Switch Who is calling to see how each caller fares with your settings.', 'The robot starts when a third of the life is left. Is that longer than ten days?', 'The warehouse app speaks TLS 1.2. The very old program speaks 1.0, and shouldn’t get in.'],
    checks: c => {
      const now = { ...start(c.life), file: c.life, used: c.life }, go = (who: string, s = now) => shake(s, c, who)
      const year = { ...start(c.life) }, due = Math.ceil((c.life * 2) / 3); for (let d = 1; d <= 400; d++) pass(year, c, d >= due && d < due + 10)
      const callers = go('reader').ok && go('app').ok, honest = !c.skip
      return [
        { name: 'Honest callers get in', pass: callers && honest, got: !callers ? `The ${go('reader').ok ? 'warehouse app' : 'reader'} was refused` : honest ? 'The reader and the app connected, with every check' : 'The app connected without checking anything', want: 'both connect, and both check' },
        { name: 'A year on its own', pass: !year.dark, got: year.dark ? `Closed for ${year.dark} days` : 'Open every day, even while the authority was away', want: 'never closed' },
        { name: 'A key is stolen', pass: c.life <= 60, got: `The stolen certificate works for up to ${c.life} days`, want: '60 days at most' },
        { name: 'An attacker in the middle', pass: !go('middle').leak, got: go('middle').leak ? 'The attacker read every label' : 'The app hung up', want: 'nothing read' },
        { name: 'Versions nobody should speak', pass: !go('old').ok && c.min !== '1.0', got: c.min === '1.0' ? 'The shop still accepts TLS 1.0' : 'TLS 1.0 was refused', want: 'TLS 1.0 and 1.1 refused' },
        { name: 'An intruder calls Orders', pass: !go('intruder').leak && go('inside').ok, got: go('intruder').leak ? 'Orders answered the intruder' : 'Orders answered the shop and nobody else', want: 'only the shop is answered' },
      ]
    },
    answer: { renew: 'full', life: 45, chain: true, min: '1.2', skip: false, inside: 'mtls' },
    wrong: [{ renew: 'full', life: 45, chain: true, min: '1.2', skip: false, inside: 'tls' }, { renew: 'file', life: 45, chain: true, min: '1.2', skip: false, inside: 'mtls' }, { renew: 'full', life: 45, chain: true, min: '1.3', skip: false, inside: 'mtls' }, { renew: 'full', life: 25, chain: true, min: '1.2', skip: false, inside: 'mtls' }, { renew: 'full', life: 45, chain: false, min: '1.2', skip: false, inside: 'mtls' }],
    questions: [
      { kind: 'choice', ask: 'A clinic’s website works in every browser. A partner’s server gets “unable to verify” from the same address. What do you check first?', options: [{ text: 'Whether the partner’s network is slow', why: 'A slow network times out. This caller got an answer and didn’t trust it.' }, { text: 'Whether the site uses TLS 1.3', why: 'A version mismatch fails earlier, with a different error, before any certificate is judged.' }, { text: 'Whether the site sends the middle certificate', right: true, why: 'Yes. Browsers often fill that gap themselves. Most servers and scripts don’t.' }] },
      { kind: 'order', ask: 'Put a TLS 1.3 handshake in order.', items: ['The caller says hello and sends its key share', 'The server answers with its key share', 'The server sends its certificate, already encrypted', 'The server signs the conversation to prove it holds the key', 'The caller checks everything and sends its request'], right: 'Right. One round trip, and the certificate itself is already private.', wrong: 'The keys come first in TLS 1.3, so that even the certificate is encrypted.' },
      { kind: 'choice', ask: 'Your payments service only accepts connections from inside the company network, with ordinary TLS. An office laptop gets infected. What can it do?', options: [{ text: 'Nothing, because the traffic is encrypted', why: 'Encryption stops others listening. The laptop would be one end of the conversation.' }, { text: 'Call payments like any other machine', right: true, why: 'Yes. Ordinary TLS proves the server to the caller, and nobody asks who the caller is. Mutual TLS does.' }, { text: 'Pretend to be the payments service', why: 'It would need a certificate for that name, signed by an authority the others trust.' }] },
      { kind: 'number', ask: 'A phone in Singapore is 180 ms from the server, there and back. TCP needs one round trip first. How long before the request can leave, with TLS 1.3?', unit: 'ms', answer: 360, within: 5, right: 'Right. One round trip for TCP and one for TLS 1.3. With TLS 1.2 it would be 540.', wrong: 'Count round trips: one for TCP, then one for the TLS 1.3 handshake. Multiply by 180.' },
    ],
    model: 'Every certificate lasts 45 days. A robot renews it with 15 days left and reloads the server, so the authority could be away for two weeks and nobody would notice.\n\nThe shop sends its full chain and accepts TLS 1.2 and 1.3. Every caller checks everything. **Switching checks off isn’t a repair**, and our build fails if someone tries.\n\nInside, services use mutual TLS with certificates from our own authority. Orders knows who is calling, and we list who may.\n\nAn alarm goes off at 10 days left. It connects from outside and reads the certificate the server really uses, because the file on the disk isn’t what readers see.',
    checklist: ['Renews without a person, with room for a bad week', 'Checks what the server really serves', 'Never turns verification off', 'Says who may call the services inside'],
    compare: { head: ['Setting', 'What it proves', 'What it leaves open'], rows: [['No TLS', 'Nothing', 'Anyone on the way can read and change it'], ['TLS with checks skipped', 'Nothing about who', 'An attacker in the middle reads everything'], ['TLS', 'The server is who it says', 'The server doesn’t know who’s calling'], ['Mutual TLS', 'Both ends are who they say', 'What the caller may do, and a certificate per service']] },
  },
}
export default lab
