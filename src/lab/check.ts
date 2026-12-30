import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { Run, type Cfg, type Lab } from './kit.ts'
import { lint, type Scene } from '../scene/types.ts'
import { BOOKS } from '../lib/books.ts'
import { CHAPTERS } from '../lib/curriculum.ts'
/** The limits suit a laptop. GitHub's shared machines measured almost four times slower. */
const SLOW = process.env.CI ? 4 : 1

// Every chapter, held to the same promises. Run some with: CH=caching,cdn pnpm labs
// labs.0-5.test.ts each take a sixth of the chapters, so they run side by side.
export function check(shard: number, of: number) {
const root = new URL('../chapters/', import.meta.url), only = process.env.CH?.split(',')
const slugs = readdirSync(root).filter(s => !s.startsWith('.') && (!only || only.includes(s))).filter((_, i) => i % of === shard)
const names = new Set(CHAPTERS.map(c => c.slug))
const clean = (s: Scene, where: string) => { const l = lint(s); assert.equal(l.length, 0, `${where}\n  ${l.slice(0, 4).join('\n  ')}`) }

for (const slug of slugs) {
  const at = (f: string) => new URL(`${slug}/${f}`, root)
  test(`${slug}: lesson`, async () => {
    assert.ok(names.has(slug), 'folder name must be a slug from the curriculum')
    const md = readFileSync(at('lesson.mdx'), 'utf8'), { scenes } = await import(at('scenes.ts').href) as { scenes: Record<string, Scene> }
    const beats = [...md.matchAll(/<Beat\s+show="([^"]+)"\s+title="([^"]+)"/g)]
    assert.ok(beats.length >= 5, `a story needs at least 5 beats, found ${beats.length}`)
    assert.equal((md.match(/<Beat\b/g) ?? []).length, beats.length, 'write <Beat show="…" title="…"> in that order')
    assert.equal(new Set(beats.map(b => b[2])).size, beats.length, 'beat titles must differ')
    for (const [, show] of beats) assert.ok(scenes[show], `no scene "${show}"`)
    for (const [k, s] of Object.entries(scenes)) { assert.ok(beats.some(b => b[1] === k), `scene "${k}" is never shown`); assert.ok(s.caption, `scene "${k}" needs a caption`); clean(s, `scene "${k}"`) }
    const books = [...md.matchAll(/<Book\s+id="(\w+)"\s+ch=(?:\{(\d+)\}|"([^"]+)")/g)]
    assert.ok(books.length >= 1, 'cite at least one book'); assert.ok(/<Real\s+name="/.test(md), 'show one real system')
    for (const [, id, n, t] of books) assert.ok((BOOKS as any)[id]?.chapters[n ?? t], `book ${id} has no checked chapter ${n ?? t}`)
    assert.ok(/Inkwell|Mara|Theo|Priya/.test(md), 'the bookshop story is missing')
    for (const r of md.match(/^related: \[(.*)\]/m)![1].split(',').map(s => s.trim())) assert.ok(names.has(r), `unknown related chapter ${r}`)
    for (const [, l] of md.matchAll(/\]\(\/learn\/([a-z0-9-]+)\)/g)) assert.ok(names.has(l), `link to unknown chapter ${l}`)
  })
  if (!existsSync(at('lab.ts'))) continue
  test(`${slug}: lab`, async () => {
    const lab = (await import(at('lab.ts').href)).default as Lab<any, Cfg>, ids = new Set(lab.controls.map(c => c.id)), acts = new Set((lab.actions ?? []).map(a => a.id))
    for (const id of ids) assert.ok(id in lab.cfg, `control "${id}" has no default`)
    const look = (r: Run<any, Cfg>, where: string) => {
      const { s, c, t } = r.now, v = lab.view(s, c, t); clean(v, `${where}, t=${t}`)
      for (const a of JSON.stringify(v).matchAll(/"act":"([^":]+)/g)) assert.ok(acts.has(a[1]), `${where}: the picture uses unknown action "${a[1]}"`)
      assert.ok(lab.say(s, c).length > 5, `${where}: say() is empty`)
      for (const x of lab.readouts(s, c)) assert.ok(!/NaN|undefined|Infinity/.test(x.value), `${where}: ${x.name} shows ${x.value}`)
      for (const ch of lab.charts ?? []) for (const k of ch.series) assert.ok(Number.isFinite(k.get(s, c)), `${where}: chart ${ch.title} is not a number`)
    }
    for (const [name, m] of Object.entries(lab.missions)) {
      const r = new Run(lab, m.setup); look(r, `${name} start`)
      const h0 = r.history(); assert.ok(!m.tasks.some(t => t.done(h0)), `${name}: already done at the start: ${m.tasks.filter(t => t.done(h0)).map(t => t.text)}`)
      const seen = m.tasks.map(() => false), mark = () => { const h = r.history(); m.tasks.forEach((t, i) => { if (!seen[i] && t.done(h)) seen[i] = true }) }
      for (const mv of m.solve) {
        if (mv[0] === 'set') for (const k of Object.keys(mv[1])) assert.ok(ids.has(k), `${name}: "Show me" sets "${k}", which has no control`)
        if (mv[0] === 'do') { const key = mv[2] !== undefined ? `${mv[1]}:${mv[2]}` : mv[1]; assert.ok(r.act(key), `${name}: "Show me" can't do ${key} at t=${r.now.t}`); look(r, `${name} after ${key}`); mark(); continue }
        for (let k = 0; k < (mv[0] === 'wait' ? mv[1] : 1); k++) { r.move(mv[0] === 'wait' ? ['wait', 1] : mv); if (k % 7 === 0) look(r, `${name}`); mark() }
      }
      look(r, `${name} end`)
      const met = new Set(), once = (v: unknown): boolean => typeof v !== 'object' || v === null || (!met.has(v) && !!met.add(v) && Object.values(v).every(once))
      for (const f of r.frames) { met.clear(); assert.ok(once(f.s), `${name}: the state holds the same object in two places`) }
      assert.ok(seen.every(Boolean), `${name}: "Show me" doesn't finish: ${m.tasks.filter((_, i) => !seen[i]).map(t => t.text)}`)
    }
    // Pushing every control to its ends must never break the picture.
    for (const c of lab.controls) for (const v of c.kind === 'number' ? [c.min, c.max] : c.kind === 'toggle' ? [true, false] : c.options.map(o => o.value)) { const r = new Run(lab, { cfg: { [c.id]: v } }); for (let i = 0; i < 40; i++) { r.tick(); if (i % 13 === 0) look(r, `${c.id}=${v}`) } }
    const p = lab.prove, base = { ...lab.cfg, ...p.start } as Cfg, mix = (d: Partial<Cfg>) => ({ ...base, ...d }) as Cfg, t0 = performance.now(), good = p.checks(mix(p.answer)), took = performance.now() - t0
    assert.ok(good.length >= 3, 'at least 3 checks'); assert.deepEqual(good.filter(c => !c.pass).map(c => `${c.name}: ${c.got}`), [], 'the answer must pass')
    assert.ok(took < 1500 * SLOW, `grading takes ${took.toFixed(0)} ms`)
    for (const w of [{}, ...p.wrong]) { const t0 = performance.now(); assert.ok(p.checks(mix(w)).some(c => !c.pass), `this design should fail: ${JSON.stringify(w)}`); const ms = performance.now() - t0; assert.ok(ms < 2500 * SLOW, `grading ${JSON.stringify(w)} takes ${ms.toFixed(0)} ms`) }
    assert.ok(p.wrong.length >= 2 && p.questions.length >= 3, 'needs 2 wrong designs and 3 questions')
    for (const q of p.questions) if (q.kind === 'choice') assert.equal(q.options.filter(o => o.right).length, 1, q.ask)
  })
}
}
