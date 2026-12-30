import { num, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// A sign-in, message by message. `trace` plays the protocol: a login server that issues codes and tokens under its own
// checks, an app that keeps its own secrets, a shelf that accepts any valid token, and an attacker who can only use
// what reaches them. The tracker is a phone app, so it can't keep a permanent secret. Everything is abstract: names, not
// bytes. `h(x)` stands for a one-way hash.
// 60,000 readers have the tracker open at once. Each needs a new token whenever the old one expires. The login server
// can renew 100 a second.
const USERS = 60000, LIMIT = 100, BACK = 'tracker.example/back', FAKE = 'tracker.example.evil.example/back'
type C = { grant: string; scope: string; exact: boolean; pkce: boolean; state: boolean; oidc: boolean; life: number; attack: string }
interface Msg { from: number; to: number; label: string; tone?: Tone; why: string }
interface Out { ok: boolean; loot: string; login: boolean }
interface S { key: string; n: number; past: (Out & { c: C })[] }
interface Code { user: string; challenge: string; back: string; spent: boolean }
interface Token { user: string; scope: string }
const [PHONE, APP, LOGIN, API, EVIL] = [0, 1, 2, 3, 4], h = (x: string) => `h(${x})`
const CAN: Record<string, string> = { read: 'see the shelf', shelf: 'see and change the shelf', all: 'use the whole account' }
const renewals = (c: C) => c.grant === 'password' ? 0 : USERS / (c.life * 60)
const long = (m: number) => m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${num(m / 60, m % 60 ? 1 : 0)} hours`

export function trace(c: C) {
  const msgs: Msg[] = [], codes: Record<string, Code> = {}, out: Out = { ok: false, loot: '', login: false }
  const say = (from: number, to: number, label: string, why: string, tone?: Tone) => { msgs.push({ from, to, label, why, tone }) }
  // The login server's rules.
  const known = (back: string) => c.exact ? back === BACK : back.startsWith('tracker.example')
  const grant = (user: string, challenge: string, back: string) => { const id = 'code ' + (Object.keys(codes).length + 1); codes[id] = { user, challenge, back, spent: false }; return id }
  const redeem = (id: string, verifier: string, back: string): Token | string => {
    const k = codes[id]
    if (!k || k.spent) return 'spent code'
    if (k.back !== back) return 'wrong address'
    if (k.challenge ? h(verifier) !== k.challenge : !!verifier) return 'wrong secret'
    k.spent = true
    return { user: k.user, scope: c.scope }
  }
  const use = (t: Token) => { out.loot = `${CAN[t.scope]} for ${long(c.life)}`; say(EVIL, API, 'token', 'The shelf accepts whoever carries a valid token. It can’t tell the attacker from the tracker.', 'bad'); say(API, EVIL, t.scope === 'all' ? 'orders, address, shelf' : 'the reader’s shelf', `The attacker can ${out.loot}.`, 'bad') }
  const add = (t: Token) => {
    say(APP, API, 'add a book + token', 'The tracker shows its token to the shelf with every request.')
    out.ok = t.scope !== 'read' && t.user === 'reader'
    if (t.scope === 'read') say(API, APP, 'refused: may only read', 'The token only allows reading, so the tracker can’t add the finished book.', 'warn')
    else if (t.user === 'reader') say(API, APP, 'added', 'The finished book is on the reader’s shelf.', 'ok')
    else { out.loot = 'read the notes this reader makes'; say(API, EVIL, 'the reader’s notes', 'The tracker is now joined to the attacker’s account. Everything the reader adds lands there.', 'bad') }
  }
  const leak = (t: Token) => { if (c.attack !== 'log') return; say(APP, EVIL, 'token, from a log', 'The tracker wrote its token into a crash report, and the attacker found it.', 'bad'); use(t) }

  if (c.grant === 'password') {
    say(PHONE, APP, 'password', 'The reader types their Inkwell password into someone else’s app.', 'warn')
    say(APP, LOGIN, 'password', 'The tracker signs in as the reader. Inkwell can’t tell them apart.')
    say(LOGIN, APP, 'token', 'The tracker gets in. It could keep the password, too.')
    add({ user: 'reader', scope: 'all' })
    if (c.attack !== 'none') { out.loot = 'use the whole account until the password changes'; say(APP, EVIL, 'saved passwords', 'The attacker copies the tracker’s records, and the password is in them.', 'bad'); say(EVIL, LOGIN, 'password', 'A password opens everything, from anywhere, until the reader changes it.', 'bad') }
    return { msgs, out }
  }
  const code = c.grant === 'code', S = c.state ? 'state-7' : '', V = code && c.pkce ? 'secret-7' : ''
  const extras = [c.state && 'state', V && 'challenge'].filter(Boolean).join(', ')
  if (c.attack === 'link') {
    say(EVIL, PHONE, 'a helpful link', 'The attacker sends a link that starts a real Inkwell sign-in, with a return address of their own.', 'bad')
    say(PHONE, LOGIN, 'open sign-in page', `The page is genuine. The return address says ${FAKE}.`)
    if (!known(FAKE)) { say(LOGIN, PHONE, 'refused: address', 'The return address isn’t the one the tracker registered, letter for letter. Inkwell stops here.', 'ok'); return { msgs, out } }
    say(PHONE, LOGIN, 'signs in, agrees', 'The address begins like the real one, so Inkwell let it pass. The reader sees nothing odd.')
    // The attacker built this request, so any PKCE secret in it is the attacker's own.
    const id = grant('reader', code && c.pkce ? h('evil-secret') : '', FAKE)
    say(LOGIN, EVIL, code ? 'code' : 'token', `Inkwell sends the reader’s ${code ? 'code' : 'token'} to the attacker’s address.`, 'bad')
    if (!code) { use({ user: 'reader', scope: c.scope }); return { msgs, out } }
    say(EVIL, LOGIN, c.pkce ? 'code + own secret' : 'code', c.pkce ? 'PKCE proves that the one who started is the one who finishes. Here that’s the attacker, both times.' : 'The attacker trades the code for a token.', 'bad')
    const t = redeem(id, c.pkce ? 'evil-secret' : '', FAKE)
    if (typeof t === 'string') say(LOGIN, EVIL, `refused: ${t}`, 'The code can’t be used.', 'ok'); else { say(LOGIN, EVIL, 'token', 'The secret matches, so Inkwell hands over a token.', 'bad'); use(t) }
    return { msgs, out }
  }
  if (c.attack === 'swap') {
    say(EVIL, LOGIN, 'signs in as themselves', 'The attacker starts a sign-in with their own account and stops halfway.', 'bad')
    const id = grant('attacker', V ? h('evil-secret') : '', BACK), what = code ? 'code' : 'token'
    say(LOGIN, EVIL, `their own ${what}`, `Inkwell answers with a ${what} for the attacker’s account.`)
    say(EVIL, PHONE, `link with that ${what}`, 'The attacker gets the reader to open the tracker’s return address with this inside.', 'bad')
    say(PHONE, APP, what, 'To the tracker it looks like the end of a sign-in.')
    if (S) { say(APP, PHONE, 'refused: not mine', 'The tracker remembers a random state for each sign-in it starts. This return doesn’t carry one.', 'ok'); return { msgs, out } }
    if (!code) { add({ user: 'attacker', scope: c.scope }); return { msgs, out } }
    say(APP, LOGIN, V ? 'code + secret' : 'code', 'The tracker tries to finish a sign-in it never began.')
    const t = redeem(id, V, BACK)
    if (typeof t === 'string') { say(LOGIN, APP, `refused: ${t}`, 'The code was made for a different secret, so Inkwell refuses. PKCE caught it at the last step.', 'ok'); return { msgs, out } }
    say(LOGIN, APP, 'token', 'The code is real. It belongs to the attacker’s account.', 'warn'); add(t)
    return { msgs, out }
  }
  say(APP, PHONE, extras || 'go to Inkwell', V ? 'The tracker makes a secret, keeps it, and sends only its hash: the challenge.' : 'The tracker opens Inkwell’s own sign-in page. It never sees the password.')
  say(PHONE, LOGIN, 'signs in, agrees', `The reader signs in at Inkwell and sees what is asked for: ${CAN[c.scope]}.`)
  const id = grant('reader', V ? h(V) : '', BACK)
  if (c.attack === 'reply') {
    say(LOGIN, PHONE, code ? 'code' : 'token', 'The reply travels in a web address, so other things on the phone may see it.')
    say(PHONE, EVIL, code ? 'code' : 'token', 'A bad app on the phone claims the tracker’s links and opens this one first.', 'bad')
    if (!code) { use({ user: 'reader', scope: c.scope }); return { msgs, out } }
    say(EVIL, LOGIN, 'code', V ? 'The attacker has the code. The secret never left the tracker.' : 'The attacker trades the code for a token.', 'bad')
    const t = redeem(id, V ? 'a guess' : '', BACK)
    if (typeof t === 'string') say(LOGIN, EVIL, `refused: ${t}`, 'The hash of the attacker’s guess doesn’t match the challenge. The code is useless to them.', 'ok'); else { say(LOGIN, EVIL, 'token', 'Nothing ties this code to the app that asked for it.', 'bad'); use(t) }
    return { msgs, out }
  }
  say(LOGIN, PHONE, code ? 'code' : 'token', code ? 'Inkwell sends back a short-lived code in the web address. It isn’t a token yet.' : 'The token itself goes into the web address, where history and other apps can see it.', code ? undefined : 'warn')
  say(PHONE, APP, (code ? 'code' : 'token') + (S && ' + state'), S ? 'The state matches the one the tracker made, so this is the end of its own sign-in.' : 'The phone hands the reply to the tracker.')
  let t: Token | string = { user: 'reader', scope: c.scope }
  if (code) { say(APP, LOGIN, V ? 'code + secret' : 'code', V ? 'Now the tracker shows the secret. Inkwell hashes it and compares.' : 'The tracker trades the code directly with Inkwell, away from the browser.'); t = redeem(id, V, BACK) }
  if (typeof t === 'string') return { msgs, out }
  out.login = c.oidc
  if (code) say(LOGIN, APP, c.oidc ? 'tokens + ID token' : 'tokens', c.oidc ? 'An access token for the shelf, one for renewing it, and a signed ID token that says who signed in.' : 'An access token for the shelf, and another for renewing it.')
  add(t); leak(t)
  return { msgs, out }
}
const key = (c: C) => JSON.stringify(c)
const pos = (s: S, c: C) => (s.key === key(c) ? s.n : 0)
const over = (s: S, c: C) => pos(s, c) >= trace(c).msgs.length
const advance = (s: S, c: C, n: number) => { const { msgs, out } = trace(c); s.n = Math.min(msgs.length, (over(s, c) ? 0 : pos(s, c)) + n); s.key = key(c); if (s.n === msgs.length) s.past = [...s.past.slice(-30), { ...out, c }] }
const ATTACKS: Record<string, string> = { none: 'Nobody interferes', reply: 'A bad app reads the reply', link: 'A look-alike return address', swap: 'The attacker swaps in their own sign-in', log: 'A token leaks from a log' }

function view(s: S, c: C): Scene {
  const { msgs, out } = trace(c), n = pos(s, c), end = n >= msgs.length, shown = msgs.slice(0, n)
  const holds = (who: number) => [...new Set(shown.filter(m => m.to === who && /token|code|password|notes|orders|shelf/.test(m.label) && !/refused|link/.test(m.label)).map(m => m.label.replace(/ \+.*|, from a log/g, '')))].join(', ')
  return {
    h: 530,
    lanes: [{ id: 'l', x: 4, y: 12, w: 712, h: 390, span: Math.max(9, msgs.length) + 0.3, actors: ['Reader’s phone', 'Tracker app', 'Inkwell login', 'Shelf', 'Attacker'], msgs: shown.map((m, i) => ({ from: m.from, to: m.to, label: m.label, tone: m.tone, t0: i + 0.35, t1: i + 0.85 })) }],
    tables: [{ id: 'who', x: 24, y: 432, w: 672, title: ATTACKS[c.attack], cols: ['Who', 'What has reached them so far'], rows: [['Tracker app', holds(APP) || 'nothing'], ['Attacker', holds(EVIL) || 'nothing'], ['Outcome', !end ? `${n} of ${msgs.length} messages` : out.loot ? `The attacker can ${out.loot}` : c.attack === 'none' ? (out.ok ? 'The book is on the shelf' : 'The tracker can’t add the book') : 'The attack got nothing']], marks: end ? { '2': out.loot ? 'bad' : out.ok || c.attack !== 'none' ? 'ok' : 'warn' } : {} }],
  }
}
const base: C = { grant: 'code', scope: 'all', exact: false, pkce: false, state: false, oidc: false, life: 1440, attack: 'none' }
const did = (h: { s: S }, ok: (p: Out & { c: C }) => boolean) => h.s.past.some(ok)
const attack = (id: string, label: string) => ({ id, label, tone: 'bad' as const, run: (s: S, c: C) => { c.attack = id; s.n = 0; s.key = key(c) } })
const lab: Lab<S, C> = {
  still: true, cfg: base,
  controls: [
    { id: 'grant', label: 'How the tracker gets in', kind: 'choice', options: [{ value: 'password', label: 'It asks for the password' }, { value: 'implicit', label: 'Token in the address (implicit)' }, { value: 'code', label: 'Authorization code' }] },
    { id: 'scope', label: 'What it asks for', kind: 'choice', options: [{ value: 'read', label: 'See the shelf' }, { value: 'shelf', label: 'See and change the shelf' }, { value: 'all', label: 'The whole account' }], when: c => c.grant !== 'password' },
    { id: 'exact', label: 'Match the return address exactly', kind: 'toggle', note: 'Otherwise Inkwell accepts any address that starts the same way', when: c => c.grant !== 'password' },
    { id: 'pkce', label: 'PKCE', kind: 'toggle', note: 'A one-time secret for each sign-in, sent as a hash first', when: c => c.grant === 'code' },
    { id: 'state', label: 'State', kind: 'toggle', note: 'A random value the tracker expects back', when: c => c.grant !== 'password' },
    { id: 'oidc', label: 'Ask who the reader is', kind: 'toggle', note: 'OpenID Connect: adds a signed ID token', when: c => c.grant === 'code' },
    { id: 'life', label: 'Each access token lasts', kind: 'number', min: 5, max: 1440, step: 5, unit: 'min', when: c => c.grant !== 'password' },
  ],
  init: () => ({ key: '', n: 0, past: [] }),
  actions: [
    { id: 'next', label: 'Next message', run: (s, c) => advance(s, c, 1) }, { id: 'all', label: 'Run to the end', run: (s, c) => advance(s, c, 99) },
    attack('reply', 'Attack: read the reply'), attack('link', 'Attack: look-alike address'), attack('swap', 'Attack: swap the sign-in'), attack('log', 'Attack: token from a log'),
    { id: 'none', label: 'Call off the attacker', when: (_s, c) => c.attack !== 'none', run: (s, c) => { c.attack = 'none'; s.n = 0; s.key = key(c) } },
  ],
  view,
  say: (s, c) => { const n = pos(s, c); return n ? trace(c).msgs[n - 1].why : c.attack === 'none' ? 'A reader taps “Connect to Inkwell” in the tracker. Step through what happens.' : `${ATTACKS[c.attack]}. Step through and see how far it gets.` },
  readouts: (s, c) => { const { out } = trace(c), end = over(s, c); return [
    { name: 'The tracker can', value: c.grant === 'password' ? 'do anything' : CAN[c.scope], tone: c.grant === 'password' || c.scope === 'all' ? 'warn' : 'plain' },
    { name: 'The attacker', value: c.attack === 'none' ? 'not here' : !end ? 'still trying' : out.loot ? 'got in' : 'got nothing', tone: end && out.loot ? 'bad' : end && c.attack !== 'none' ? 'ok' : 'plain' },
    { name: 'Tokens renewed', value: c.grant === 'password' ? 'None' : `${num(renewals(c), renewals(c) < 10 ? 1 : 0)} a second`, tone: renewals(c) > LIMIT ? 'bad' : 'plain' },
  ] },
  missions: {
    explore: {
      title: 'Stop asking for the password', say: 'A reading tracker wants to add finished books to readers’ Inkwell shelves. Today it asks for **the Inkwell password**. Step through and see where the password goes. Then change how the tracker gets in.',
      setup: { cfg: { grant: 'password' } },
      tasks: [{ text: 'Follow the password version to the end', done: h => did(h, p => p.c.grant === 'password') }, { text: 'Add a book without the tracker ever holding a password or a token from the address', done: h => did(h, p => p.c.grant === 'code' && p.ok) }, { text: 'Do it again when the tracker can only touch the shelf', done: h => did(h, p => p.c.grant === 'code' && p.ok && p.c.scope === 'shelf') }],
      hints: ['Press Next message and read the line under the picture each time.', 'Set How the tracker gets in to Authorization code, then step through again.', 'What it asks for is a scope. Seeing the shelf isn’t enough to add a book.'],
      learned: 'OAuth lets a reader give an app **a limited pass instead of a password**. The reader signs in at Inkwell, Inkwell gives the app a token, and the token says what it’s good for.',
      solve: [['do', 'next'], ['do', 'next'], ['do', 'all'], ['set', { grant: 'code' }], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'all'], ['set', { scope: 'shelf' }], ['do', 'all']],
    },
    simulate: {
      title: 'Choose how long a pass lasts', say: 'Tokens leak. When one does, two things limit the damage: **what it allows and how long it lasts**. But 60,000 readers use the tracker at once, and every expiry means a renewal. The login server manages 100 a second.',
      setup: { cfg: { exact: true, pkce: true, state: true } },
      tasks: [{ text: 'Leak a token that opens the whole account for a day', done: h => did(h, p => p.c.attack === 'log' && p.c.scope === 'all' && p.c.life >= 1440) }, { text: 'Overload the login server with renewals', done: h => h.used('life') > 0 && renewals(h.c) > LIMIT }, { text: 'Leak a token that only touches the shelf, for 30 minutes or less, with the login server coping', done: h => did(h, p => p.c.attack === 'log' && p.c.scope === 'shelf' && p.c.life <= 30 && renewals(p.c) <= LIMIT) }],
      hints: ['Choose the attack that steals a token from a log, then run to the end.', 'Renewals a second are readers ÷ seconds. Move the time down and watch Tokens renewed.', '60,000 readers ÷ 100 a second is 600 seconds, so 10 minutes is the shortest that works.'],
      learned: 'A bearer token works for anyone who holds it. Short life and narrow scope decide what a leak costs, and renewals set the limit on how short.',
      solve: [['do', 'log'], ['do', 'all'], ['set', { life: 5 }], ['set', { life: 15 }], ['set', { scope: 'shelf' }], ['do', 'all']],
    },
    break: {
      title: 'Play the attacker', say: 'This sign-in works, and each piece is missing a check. You’re the attacker now. Run **three different attacks** to the end and see what each one wins.',
      setup: { cfg: { scope: 'shelf', life: 60 } },
      tasks: [{ text: 'Get a token by reading the reply', done: h => did(h, p => p.c.attack === 'reply' && !!p.loot) }, { text: 'Have Inkwell send the reply to you', done: h => did(h, p => p.c.attack === 'link' && !!p.loot) }, { text: 'Collect a reader’s notes in your own account', done: h => did(h, p => p.c.attack === 'swap' && !!p.loot) }],
      hints: ['Pick an attack, then press Next message and follow the red lines.', 'The look-alike address begins with the real one. Inkwell only compares the beginning.', 'The third is the odd one: the attacker gives something away, and the reader’s notes come to it.'],
      learned: 'The code has to come **back to the right address**, be used by **the app that asked**, and belong to **the sign-in that was started**. Each attack breaks one of those three.',
      solve: [['do', 'reply'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'all'], ['do', 'link'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'all'], ['do', 'swap'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'next'], ['do', 'all']],
    },
    fix: {
      title: 'Close each hole, and test it', say: 'Turn on **PKCE** first and try all the attacks again. One of them still gets through, because the attacker builds that request. Find it, close it, and check that an honest sign-in still works.',
      setup: { cfg: { scope: 'shelf', life: 60 } },
      tasks: [{ text: 'Use PKCE to make a stolen reply worthless', done: h => did(h, p => p.c.attack === 'reply' && p.c.pkce && !p.loot) }, { text: 'Find the attack that beats PKCE, and win with it', done: h => did(h, p => p.c.pkce && !!p.loot && p.c.attack === 'link') }, { text: 'Stop the look-alike address and the swap', done: h => did(h, p => p.c.attack === 'link' && !p.loot) && did(h, p => p.c.attack === 'swap' && !p.loot) }, { text: 'Add a book with PKCE, state and exact matching all on', done: h => did(h, p => p.ok && p.c.attack === 'none' && p.c.pkce && p.c.exact && p.c.state) }],
      hints: ['PKCE checks that whoever started the sign-in finishes it. Who starts it in the look-alike attack?', 'The login server has to refuse the return address before anybody signs in.', 'State stops the swap at the tracker. PKCE stops it one step later, at Inkwell.'],
      learned: 'PKCE ties a code to the app that asked for it. Exact matching decides where replies may go. State ties the reply to the reader’s own sign-in. PKCE catches a swap too, one step later, so an app may lean on it alone **once it knows the server enforces it**.',
      solve: [['set', { pkce: true }], ['do', 'reply'], ['do', 'all'], ['do', 'link'], ['do', 'all'], ['set', { exact: true }], ['do', 'all'], ['set', { state: true }], ['do', 'swap'], ['do', 'all'], ['do', 'none'], ['do', 'all']],
    },
  },
  prove: {
    title: 'Write the rules for apps that use Inkwell', say: 'More apps want to connect. Set the rules they must follow. The tracker has to **add books and greet the reader by name**, a leaked token may work for an hour at most, and the login server can renew 100 tokens a second.',
    start: { grant: 'implicit', scope: 'all', exact: false, pkce: false, state: false, oidc: false, life: 1440, attack: 'none' },
    hints: ['Start with the way in. Two of the three can’t pass, whatever else you switch on.', 'A token for the shelf says nothing about who the reader is. Something else does.', 'Between 10 and 60 minutes satisfies both the leak and the login server.'],
    checks: c => {
      const go = (attack: string) => trace({ ...c, attack }).out, honest = go('none'), log = go('log'), r = renewals(c)
      const safe = (attack: string, name: string) => { const o = go(attack); return { name, pass: !o.loot, got: o.loot ? `The attacker can ${o.loot}` : 'The attacker gets nothing', want: 'nothing gained' } }
      return [
        { name: 'An honest sign-in', pass: honest.ok && honest.login, got: !honest.ok ? 'The tracker can’t add a book' : honest.login ? 'Book added, and the reader’s name is known' : 'Book added, but nothing says who the reader is', want: 'a book added and a proven name' },
        safe('reply', 'The reply is read on the way'), safe('link', 'A look-alike return address'), safe('swap', 'A swapped sign-in'),
        { name: 'A token leaks', pass: c.grant !== 'password' && c.scope !== 'all' && c.life <= 60, got: `The attacker can ${log.loot}`, want: 'the shelf only, an hour at most' },
        { name: 'The login server copes', pass: r <= LIMIT, got: `${num(r)} renewals a second`, want: '100 at most' },
      ]
    },
    answer: { grant: 'code', scope: 'shelf', exact: true, pkce: true, state: true, oidc: true, life: 15 },
    wrong: [{ grant: 'implicit', scope: 'shelf', exact: true, state: true, life: 15 }, { grant: 'code', scope: 'shelf', exact: false, pkce: true, state: true, oidc: true, life: 15 }, { grant: 'code', scope: 'shelf', exact: true, pkce: false, state: true, oidc: true, life: 15 }, { grant: 'code', scope: 'shelf', exact: true, pkce: true, state: true, oidc: true, life: 5 }, { grant: 'code', scope: 'all', exact: true, pkce: true, state: true, oidc: true, life: 60 }],
    questions: [
      { kind: 'order', ask: 'Put an authorization code sign-in with PKCE in order.', items: ['The app makes a secret and keeps it', 'The app sends the reader to the login page, with the secret’s hash', 'The login server sends a code back through the browser', 'The app sends the code and the secret straight to the login server', 'The login server compares the hash and issues tokens'], right: 'Right. The secret only travels at the end, and never through the browser’s address bar.', wrong: 'The hash goes first and the secret last. In between, only the code passes through the browser.' },
      { kind: 'choice', ask: 'An app receives an access token for a photo service. It decides that whoever brought the token must be its owner, and signs them in. What’s wrong?', options: [{ text: 'Nothing, because the token is genuine', why: 'It’s genuine, but it says what may be done with the photos. Another app could have been given it and passed it on.' }, { text: 'The token might expire while they’re signed in', why: 'That’s easy to handle. The larger trouble is that the token was never made for this app.' }, { text: 'It needs an ID token that was issued for this app', right: true, why: 'Yes. An ID token says who signed in, when, and for which app. That’s the part OpenID Connect adds.' }] },
      { kind: 'choice', ask: 'A phone app contains a fixed client secret, the same in every copy. What does the secret prove?', options: [{ text: 'Nothing, because anyone can unpack the app and read it', right: true, why: 'Yes. Apps on other people’s devices are public clients. They need a fresh secret for each sign-in, which is PKCE.' }, { text: 'That the request comes from the real app', why: 'Only if nobody can copy it, and every installed app carries a copy.' }, { text: 'That the reader is who they say', why: 'The reader proves that at the login page. A client secret is about the app.' }] },
      { kind: 'number', ask: '36,000 people use an app at the same moment, and access tokens last 20 minutes. About how many renewals a second should the login server expect?', unit: 'a second', answer: 30, within: 1, right: 'Right. 20 minutes is 1,200 seconds, and 36,000 ÷ 1,200 is 30.', wrong: 'Everyone renews once per token life. Divide the people by the seconds in 20 minutes.' },
    ],
    model: 'Apps connect to Inkwell with **the authorization code flow and PKCE**. We don’t offer the implicit grant or the password grant at all.\n\nReturn addresses are registered in advance and must match exactly. PKCE would stop a swapped sign-in too; apps also send a state value and check it, so a reply that isn’t theirs is dropped at once. They ask for the shelf only, and the reader sees that on the consent page.\n\nAccess tokens last 15 minutes, which means about 67 renewals a second. Each refresh token works once, and using an old one cancels the whole set.\n\nIf an app needs to know who the reader is, it asks for an ID token and checks that it was issued for that app.',
    checklist: ['Names the flow, and the ones that aren’t allowed', 'Says where replies may go', 'Says what a leaked token could do, and for how long', 'Keeps “may do this” separate from “is this person”'],
    compare: { head: ['Piece', 'What it’s for', 'What it doesn’t do'], rows: [['PKCE', 'Ties a code to the app that asked', 'Help when the attacker starts the sign-in'], ['Exact return address', 'Decides who may receive a code', 'Protect the code once it’s on the phone'], ['State', 'Ties the reply to this reader’s own request', 'Stop somebody else using a stolen code'], ['Short access tokens', 'Limit how long a leak hurts', 'Prevent the leak'], ['ID token', 'Says who signed in, and to which app', 'Give access to anything']] },
  },
}
export default lab
