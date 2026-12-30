import { num, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// 40 staff work from 08:00 to 16:00. One tick is 6 minutes. In each tick a person opens Stock or Support with a chance of
// one in three, and Refunds with one in seven. Each tool keeps its own session for a fixed time after sign-in.
// Separate passwords: when a session ends, the tool asks for its own password. When someone leaves, Theo closes the
// accounts on his list: Stock after an hour, Support after three. Refunds isn't on the list.
// Single sign-on: the tool sends the browser to the login service. If that person's sign-in there is still good, they come
// straight back; if not, they type one password. Closing an account ends the sign-in, but not sessions the tools already have.
// Notices: the login service tells tools at once when a sign-in ends. Support is old and can't receive them.
const DT = 0.1, STAFF = 40, TOOLS = ['Stock', 'Support', 'Refunds'], P = [0.33, 0.33, 0.14], HEARS = [true, false, true], CLOSED = [1, 3, Infinity], OUTAGE = 1.5
type C = { mode: string; idp: number; app: number; notice: boolean; copies: number }
interface S {
  /** idp and app hold when each session began; a session is good while it is younger than the setting allows. */
  t: number; mode: string; idp: number[]; app: number[][]; stuck: boolean[]; typing: boolean[]; typed: number; trips: number; hist: number[]; downTill: number; outages: number
  left: { at: number; open: boolean[]; last: number[] } | null; lost: { at: number; open: boolean; last: number } | null; shared: '' | 'in' | 'asked'
}
const TEMP = 0, THEO = 1, TRAIN = 2
const down = (s: S, c: C) => c.mode === 'sso' && c.copies === 1 && s.downTill > s.t
const NEVER = -999
const signed = (s: S, c: C, i: number) => c.mode === 'sso' && s.t - s.idp[i] < c.idp - 1e-6, has = (s: S, c: C, i: number, a: number) => s.t - s.app[i][a] < c.app - 1e-6
const working = (t: number) => (t + 1e-6) % 24 < 8
const any = (s: S, c: C, i: number) => TOOLS.some((_, a) => has(s, c, i, a))
/** Person i opens tool a. Returns false if they can't get in. */
function open(s: S, c: C, i: number, a: number) {
  if (has(s, c, i, a)) return true
  if (c.mode === 'separate') s.typed++
  else {
    s.trips++
    if (down(s, c)) return false
    if (!signed(s, c, i)) { s.typed++; s.typing[i] = true; s.idp[i] = s.t }
  }
  s.app[i][a] = s.t
  return true
}
function end(s: S, c: C, i: number) { s.idp[i] = NEVER; if (c.notice) HEARS.forEach((ok, a) => { if (ok) s.app[i][a] = NEVER }) }
/** What the person who left, and whoever found the laptop, can still reach without knowing any password. */
function strangers(s: S, c: C) {
  if (s.left) s.left.open = s.left.open.map((_, a) => { const ok = c.mode === 'separate' ? s.t - s.left!.at < CLOSED[a] : has(s, c, TEMP, a); if (ok) s.left!.last[a] = s.t; return ok })
  if (s.lost) {
    if (signed(s, c, TRAIN) && !down(s, c)) s.app[TRAIN] = s.app[TRAIN].map((x, a) => has(s, c, TRAIN, a) ? x : s.t)
    s.lost.open = any(s, c, TRAIN); if (s.lost.open) s.lost.last = s.t
  }
}
function step(s: S, c: C, rnd: () => number, t: number) {
  if (s.mode !== c.mode) { s.mode = c.mode; s.idp = s.idp.map(() => NEVER); s.app = s.app.map(() => [NEVER, NEVER, NEVER]) } // a new way in, so everyone starts again
  s.t = t; s.typing = s.typing.map(() => false)
  const before = s.trips
  if (t % 24 < DT / 2) { s.typed = 0; s.trips = 0 }
  for (let i = 0; i < STAFF; i++) {
    if (!working(t)) { s.stuck[i] = false; continue }
    for (let a = 0; a < 3; a++) { const go = rnd() < P[a]; if (go && !(i === TEMP && s.left) && !(i === TRAIN && s.lost)) s.stuck[i] = !open(s, c, i, a) }
  }
  s.hist = [...s.hist.slice(-9), Math.max(0, s.trips - before)]
  strangers(s, c)
}
const hour = (s: S) => sum(s.hist) / STAFF, stuck = (s: S) => s.stuck.filter(Boolean).length, inside = (s: S) => s.left ? s.left.open.filter(Boolean).length : 0
const kept = (s: S, a: number) => s.left ? Math.max(0, s.left.last[a] - s.left.at) + (s.left.last[a] > s.left.at ? DT : 0) : 0
const span = (h: number) => h < 0.95 ? `${Math.round(h * 60)} min` : `${num(h, h % 1 > 0.05 && h % 1 < 0.95 ? 1 : 0)} h`
const clock = (t: number) => { const m = Math.round(((t + 8) % 24) * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

function view(s: S, c: C): Scene {
  const sso = c.mode === 'sso', dark = down(s, c), hurt = s.downTill > s.t && c.copies === 2
  const cell = (i: number): SCell => i === TEMP && s.left ? { t: 'x', tone: inside(s) ? 'bad' : 'dim', solid: inside(s) > 0 } : i === TRAIN && s.lost ? { t: '?', tone: s.lost.open ? 'bad' : 'dim', solid: s.lost.open } : s.stuck[i] ? { t: '!', tone: 'bad' } : s.typing[i] ? { t: '*', tone: 'warn', solid: true } : { tone: working(s.t) && any(s, c, i) ? 'ok' : 'plain' }
  const at = (a: number) => 80 + a * 130
  return {
    h: 480,
    texts: [{ id: 'clock', x: 36, y: 44, t: `${clock(s.t)}, day ${Math.floor((s.t + 8 + 1e-6) / 24) + 1}`, size: 'lg' }, { id: 'key', x: 36, y: 246, t: '* types a password, ! is locked out,\nx is the temp who left, ? is the lost laptop' }],
    grids: [{ id: 'staff', x: 36, y: 94, cols: 10, size: 31, title: 'Forty staff. Green is working', cells: Array.from({ length: STAFF }, (_, i) => cell(i)) }],
    nodes: [
      { id: 'idp', kind: 'lock', x: 470, y: at(1), name: 'Login service', sub: !sso ? 'not used' : dark ? 'down' : hurt ? '1 of 2 copies up' : c.copies === 2 ? '2 copies' : '1 copy', off: dark, tone: !sso ? 'dim' : dark ? 'bad' : hurt ? 'warn' : 'ok' },
      ...TOOLS.map((name, a) => ({ id: 't' + a, kind: (['box', 'phone', 'doc'] as const)[a], x: 645, y: at(a), name, sub: !sso ? 'own passwords' : c.notice ? (HEARS[a] ? 'hears notices' : 'can’t hear notices') : `trusts for ${span(c.app)}`, tone: (s.left?.open[a] ? 'bad' : 'plain') as Tone })),
    ],
    links: TOOLS.map((_, a) => ({ from: 'idp', to: 't' + a, tone: (sso ? (dark ? 'bad' : 'plain') : 'dim') as Tone, dash: !sso, cut: dark, flow: sso && !dark && hour(s) > 0 ? Math.min(2, 0.3 + hour(s) / 5) : 0 })),
    tables: [{ id: 'who', x: 36, y: 330, w: 340, title: s.left ? `The temp left ${span(s.t - s.left.at)} ago` : 'The temp still works here', cols: ['Tool', 'Can they open it?', 'Kept access for'], rows: TOOLS.map((n, a) => [n, s.left ? (s.left.open[a] ? 'yes' : 'no') : 'yes', s.left ? (kept(s, a) ? span(kept(s, a)) : 'no time') : '']), marks: s.left ? Object.fromEntries(TOOLS.map((_, a) => [a, s.left!.open[a] ? 'bad' : 'ok'])) : {} }],
  }
}
const lab: Lab<S, C> = {
  dt: DT, unit: 'h', ms: 130,
  cfg: { mode: 'sso', idp: 10, app: 8, notice: false, copies: 1 },
  controls: [
    { id: 'mode', label: 'Passwords', kind: 'choice', options: [{ value: 'separate', label: 'One per tool' }, { value: 'sso', label: 'Single sign-on' }] },
    { id: 'idp', label: 'A sign-in lasts', kind: 'number', min: 1, max: 72, unit: 'h', note: 'At the login service, before it asks for the password again', when: c => c.mode === 'sso' },
    { id: 'app', label: 'Each tool trusts it for', kind: 'number', min: 0.25, max: 12, step: 0.25, unit: 'h', note: 'Before the tool checks with the login service again' },
    { id: 'notice', label: 'Tell the tools when a sign-in ends', kind: 'toggle', note: 'Signing out then ends everything, too', when: c => c.mode === 'sso' },
    { id: 'copies', label: 'Copies of the login service', kind: 'number', min: 1, max: 2, when: c => c.mode === 'sso' },
  ],
  init: c => ({ t: 0, mode: c.mode, idp: Array(STAFF).fill(NEVER), app: Array.from({ length: STAFF }, () => [NEVER, NEVER, NEVER]), stuck: Array(STAFF).fill(false), typing: Array(STAFF).fill(false), typed: 0, trips: 0, hist: [], downTill: 0, outages: 0, left: null, lost: null, shared: '' }),
  step, view,
  actions: [
    { id: 'leave', label: 'The temp’s last day', when: s => !s.left, run: (s, c) => { if (!down(s, c)) for (const a of [0, 1, 2]) s.app[TEMP][a] = s.t; s.left = { at: s.t, open: [true, true, true], last: [s.t, s.t, s.t] }; end(s, c, TEMP); strangers(s, c) } },
    { id: 'signout', label: 'Theo signs out of Stock on the shared computer', when: (s, c) => any(s, c, THEO), run: (s, c) => { s.app[THEO][0] = NEVER; if (c.mode === 'sso' && c.notice) end(s, c, THEO); s.shared = signed(s, c, THEO) ? 'in' : 'asked' } },
    { id: 'lose', label: 'A laptop is left on a train', tone: 'bad', when: (s, c) => !s.lost && any(s, c, TRAIN), run: (s, c) => { s.lost = { at: s.t, open: true, last: s.t }; strangers(s, c) } },
    { id: 'down', label: 'A login server dies', tone: 'bad', when: (s, c) => c.mode === 'sso' && s.downTill <= s.t, run: s => { s.downTill = s.t + OUTAGE; s.outages++ } },
  ],
  say: (s, c) => {
    if (stuck(s)) return `The login service is down. ${stuck(s)} people can’t get into the tools they need.`
    if (s.left && inside(s)) return `The temp’s account is closed, and they can still open ${TOOLS.filter((_, a) => s.left!.open[a]).join(', ').replace(/, (?=[^,]*$)/, ' and ')}. ${c.mode === 'separate' ? 'Nobody has closed it there.' : 'The tool hasn’t checked since.'}`
    if (s.lost?.open) return 'Whoever found the laptop is still signed in, and nobody has reported it.'
    if (s.downTill > s.t && c.mode === 'sso') return c.copies === 2 ? 'One login server died and the other took over. Nobody noticed.' : 'The login service is down. People with a session carry on, for now.'
    if (s.shared === 'in') return 'Theo signed out of Stock. The next person clicked “Sign in” and became Theo, with no password asked.'
    if (s.left) return 'The temp can’t open anything any more.'
    if (!working(s.t)) return 'Everyone has gone home.'
    return `Each person has typed ${num(s.typed / STAFF, 1)} passwords today. ${c.mode === 'sso' ? 'One sign-in opens all three tools.' : 'Each tool asks for its own.'}`
  },
  readouts: (s, c) => [
    { name: 'Passwords typed, each', value: num(s.typed / STAFF, 1), tone: s.typed / STAFF > 2 ? 'warn' : 'plain' }, { name: 'Sent to login, each', value: c.mode === 'sso' ? `${num(hour(s), 1)} an hour` : 'Never' },
    { name: 'Locked out now', value: num(stuck(s)), tone: stuck(s) ? 'bad' : 'ok' }, { name: 'Lost laptop worked for', value: s.lost ? span(s.lost.last - s.lost.at) : 'None lost', tone: s.lost?.open ? 'bad' : 'plain' }, { name: 'Shared computer', value: s.shared === 'in' ? 'Still Theo' : s.shared ? 'Asks who you are' : 'Not tried', tone: s.shared === 'in' ? 'bad' : 'plain' },
  ],
  charts: [{ title: 'People locked out', floor: 40, series: [{ name: 'Locked out', get: stuck }] }, { title: 'Tools a leaver can open', floor: 3, series: [{ name: 'Tools', get: inside }] }],
  missions: {
    explore: {
      title: 'Close one account, three times', say: 'Staff have a password for every tool. Today is the temp’s last day. Theo closes accounts **from a list he keeps**. Press the button, let time run and watch the table.',
      setup: { cfg: { mode: 'separate', app: 2 }, script: [['wait', 15]] },
      tasks: [{ text: 'Find a tool the temp can still open 4 hours later', done: h => !!h.s.left && h.c.mode === 'separate' && h.s.t - h.s.left.at >= 4 && inside(h.s) > 0 }, { text: 'Give staff one sign-in, and lock the temp out of everything', done: h => h.c.mode === 'sso' && !!h.s.left && inside(h.s) === 0 }, { text: 'Get through an hour on single sign-on with nobody locked out', done: h => h.held(10, (s, c) => c.mode === 'sso' && working(s.t) && stuck(s) === 0 && hour(s) > 0) }],
      hints: ['The list has Stock and Support on it.', 'Change Passwords to Single sign-on. The login service knows the temp has left.', 'Staff arrive at 08:00. If it’s night in the shop, play on until morning.'],
      learned: 'With one login service there’s **one account to close**. Every tool asks the same place who someone is, so there’s no list to forget.',
      solve: [['do', 'leave'], ['wait', 42], ['set', { mode: 'sso' }], ['wait', 16]],
    },
    simulate: {
      title: 'Choose how long trust lasts', say: 'There are two clocks. The **login service** decides how long a sign-in lasts. Each **tool** decides how long to trust it before asking again. Too short, and people are interrupted all day. Too long, and a lost laptop stays open for days.',
      setup: { cfg: { idp: 1, app: 0.25, copies: 2 }, script: [['wait', 5]] },
      tasks: [{ text: 'See people sent to the login service 4 times an hour each', done: h => h.ever(s => hour(s) >= 4) }, { text: 'Bring that under 3 an hour for 2 hours of work', done: h => h.held(20, s => working(s.t) && s.hist.length >= 10 && hour(s) < 3) }, { text: 'Lose a laptop that works for more than an hour, and stops within 12, with sign-ins lasting at least 8 hours', done: h => !!h.s.lost && !h.s.lost.open && h.c.idp >= 8 && h.s.lost.last - h.s.lost.at <= 12 && h.s.lost.last - h.s.lost.at > 1 }],
      hints: ['Each tool trusts it for a quarter of an hour now. With three tools that’s up to twelve trips an hour.', 'Try 1.5 hours for the tools.', 'Set the sign-in to 9 hours, lose the laptop and play until its session runs out. Speed 5× helps.'],
      learned: 'The login session decides how often people type a password. The tool’s own session decides **how old its knowledge may be**. They’re separate settings with separate jobs.',
      solve: [['wait', 14], ['set', { app: 1.5 }], ['set', { idp: 9 }], ['wait', 40], ['do', 'lose'], ['wait', 110]],
    },
    break: {
      title: 'Three ways one sign-in goes wrong', say: 'Single sign-on is live, and tools trust a sign-in for 8 hours. Now find its weak spots: somebody **leaves**, somebody **signs out**, and the login service **stops**.',
      setup: { cfg: { idp: 10, app: 8 }, script: [['wait', 15]] },
      tasks: [{ text: 'Let the temp use Refunds for 3 hours after leaving', done: h => kept(h.s, 2) >= 3 && h.c.mode === 'sso' }, { text: 'Sign Theo out and have the next person become Theo', done: h => h.ever(s => s.shared === 'in') }, { text: 'Lock 30 people out at once', done: h => h.ever(s => stuck(s) >= 30) }],
      hints: ['Close the temp’s account and let three hours pass. The tool never asks again.', 'Signing out of Stock ends Stock’s session. It doesn’t touch the login service.', 'With 8 hours of trust, an outage barely shows. Make each tool trust it for half an hour, then break the login service during working hours.'],
      learned: 'Tools keep their own memory of who you are. That memory **outlives a closed account and a sign-out**. Shorten it, and every tool depends on the login service minute by minute.',
      solve: [['do', 'leave'], ['do', 'signout'], ['wait', 32], ['set', { app: 0.5 }], ['wait', 8], ['do', 'down'], ['wait', 12]],
    },
    fix: {
      title: 'Make leaving mean leaving', say: 'The temp must lose **Refunds at once** and everything else within 2 hours. Signing out must mean it. And a dead login server mustn’t stop the day’s work. Notices do a lot, but one old tool can’t hear them.',
      setup: { cfg: { idp: 10, app: 8 }, script: [['wait', 15]] },
      tasks: [{ text: 'Close the temp’s account and shut Refunds at once', done: h => !!h.s.left && h.used('leave') > 0 && !h.s.left.open[2] && kept(h.s, 2) <= 0.2 && h.c.mode === 'sso' }, { text: 'Have every tool shut within 2 hours of leaving', done: h => !!h.s.left && inside(h.s) === 0 && Math.max(...[0, 1, 2].map(a => kept(h.s, a))) <= 2.11 && h.c.mode === 'sso' }, { text: 'Sign Theo out so that the next person is asked who they are', done: h => h.c.mode === 'sso' && h.used('signout') > 0 && h.s.shared === 'asked' }, { text: 'Lose a login server and lock nobody out for an hour, with trust of 2 hours or less', done: h => h.s.outages > 0 && h.held(10, (s, c) => s.downTill > s.t - 0.5 && stuck(s) === 0 && c.app <= 2 && c.mode === 'sso' && working(s.t)) }],
      hints: ['Change the settings first, and let the temp leave after that. A notice is only sent at the moment a sign-in ends.', 'Support can’t hear notices, so only its own clock will end the session. Set it to 2 hours or less.', 'If every tool asks the login service all day, one server isn’t enough.'],
      learned: 'Notices end sessions at once where tools listen. **Short sessions are the safety net** where they don’t. And whatever everything depends on needs a second copy.',
      solve: [['set', { notice: true }], ['set', { app: 1.5 }], ['set', { copies: 2 }], ['do', 'leave'], ['do', 'signout'], ['wait', 18], ['do', 'down'], ['wait', 14]],
    },
  },
  prove: {
    title: 'Set the sign-in rules for Inkwell', say: 'One password a day, tools that don’t nag, and doors that shut when someone leaves. The tests run a working day, let the temp go, lose a laptop, stop a login server and use the shared computer.',
    start: { mode: 'sso', idp: 72, app: 8, notice: false, copies: 1 },
    hints: ['Take the two clocks one at a time. What does each protect against?', 'The nagging test counts trips to the login service. The leaving test wants them often enough.', 'Look between 1 and 2 hours for the tools, and near a working day for the sign-in.'],
    checks: c => {
      const seeds = [1, 2], at = (script: [number, string][], ticks: number, k: number) => run(lab, c, ticks, script, k), most = (f: (k: number) => number) => Math.max(...seeds.map(f))
      const day = seeds.map(k => at([], 79, k).at(-1)!.s), typed = Math.max(...day.map(s => s.typed / STAFF)), trips = Math.max(...day.map(s => s.trips / STAFF))
      const gone = seeds.map(k => at([[20 + k * 6, 'leave']], 130, k).at(-1)!.s), refunds = Math.max(...gone.map(s => kept(s, 2))), all = Math.max(...gone.map(s => Math.max(kept(s, 0), kept(s, 1), kept(s, 2))))
      const laptop = most(k => { const l = at([[15 + k * 3, 'lose']], 240, k).at(-1)!.s.lost; return l ? (l.open ? 99 : l.last - l.at) : 99 })
      const out = most(k => Math.max(...at([[30, 'down']], 48, k).slice(30).map(f => stuck(f.s)))), shared = at([[25, 'signout']], 26, 1).at(-1)!.s.shared
      return [
        { name: 'A normal day', pass: typed <= 1.5 && trips <= 24, got: `${num(typed, 1)} passwords and ${num(trips)} trips to login for each person`, want: '1.5 passwords and 24 trips at most' },
        { name: 'The temp leaves', pass: refunds <= 0.21 && all <= 2.11, got: `Refunds open for ${refunds ? span(refunds) : 'no time'}, the last tool for ${span(all)}`, want: 'Refunds shut within 12 minutes, all within 2 hours' },
        { name: 'A laptop is lost and nobody notices', pass: laptop <= 12, got: laptop > 90 ? 'Still signed in the next morning' : `It worked for ${span(laptop)}`, want: '12 hours at most' },
        { name: 'The shared computer', pass: shared === 'asked', got: shared === 'asked' ? 'The next person was asked who they are' : 'The next person was signed in as Theo', want: 'signing out means out' },
        { name: 'A login server dies', pass: out <= 2, got: `${out} people locked out at worst`, want: '2 at most' },
      ]
    },
    answer: { idp: 10, app: 1.5, notice: true, copies: 2 },
    wrong: [{ idp: 10, app: 0.25, notice: true, copies: 2 }, { idp: 10, app: 8, notice: true, copies: 2 }, { idp: 10, app: 1.5, notice: false, copies: 2 }, { idp: 10, app: 1.5, notice: true, copies: 1 }, { idp: 1, app: 1.5, notice: true, copies: 2 }],
    questions: [
      { kind: 'choice', ask: 'A nurse’s account is disabled at 10:00. At 10:40 she can still open the rota. The rota uses single sign-on. What’s the most likely reason?', options: [{ text: 'The login service forgot to save the change', why: 'New sign-ins would show that. The rota isn’t making a new sign-in.' }, { text: 'The rota has its own session and hasn’t asked again', right: true, why: 'Yes. A tool checks when it signs you in. After that it trusts its own cookie until that runs out or it’s told to drop it.' }, { text: 'She knows an old password', why: 'With single sign-on the rota has no password of its own to accept.' }] },
      { kind: 'number', ask: 'Staff use 4 tools all day. Each tool trusts a sign-in for 2 hours. In an 8-hour day, about how many times is each person sent to the login service?', unit: 'times', answer: 16, within: 0, right: 'Right. Each tool asks 4 times in 8 hours, and there are 4 tools. Most of those trips are silent.', wrong: 'Work out how often one tool asks in 8 hours, then multiply by the tools.' },
      { kind: 'choice', ask: 'A small firm buys a hosted tool that only speaks SAML. Its login service speaks OpenID Connect. What fits?', options: [{ text: 'An identity broker between the two', right: true, why: 'Yes. It accepts one kind of sign-in and issues the other, so neither side has to change.' }, { text: 'A second password for that tool', why: 'It works, and brings back the account nobody remembers to close.' }, { text: 'OAuth access tokens in place of SAML', why: 'The tool only understands SAML. Access tokens say what may be done, and don’t sign a person in.' }] },
      { kind: 'choice', ask: 'With everything behind one sign-in, a stolen password opens every tool. What helps most?', options: [{ text: 'Make people change it every month', why: 'People then choose weaker ones, and a stolen password works until the next change.' }, { text: 'Go back to a password for each tool', why: 'People reuse them, so one theft often opens several tools anyway, and you lose the single place to shut the door.' }, { text: 'A second proof at the login service, such as a passkey or security key', right: true, why: 'Yes. You only have to add it in one place, and every tool behind it gains.' }] },
    ],
    model: 'Staff sign in once, at one login service, with a password and a security key. **A sign-in lasts 10 hours**, so nobody types it twice in a day, and a lost laptop stops working that night.\n\nEach tool checks again every 90 minutes. When an account closes or someone signs out, the login service tells the tools at once. Support can’t receive that, so its 90 minutes are the longest a leaver keeps anything.\n\nWe run two login servers, because every tool now depends on them. For the day both fail, two of us hold sealed emergency accounts, and using one sends a message to everybody.',
    checklist: ['Sets both clocks and says what each is for', 'Says what happens to open sessions when someone leaves', 'Has a plan for the login service being down', 'Names a tool that doesn’t follow the rules, and what covers it'],
    compare: { head: ['Choice', 'Good for', 'Watch out for'], rows: [['A password per tool', 'Two tools and three people', 'Forgotten accounts and reused passwords'], ['Single sign-on, long tool sessions', 'Few interruptions; riding out an outage', 'People who left keep their access for hours'], ['Single sign-on, short tool sessions', 'Catching changes soon', 'The login service must never be down'], ['Notices to tools', 'Shutting sessions at once', 'Only works where the tool supports them']] },
  },
}
export default lab
