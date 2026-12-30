# How to write a chapter

A chapter is four files in `src/chapters/<slug>/`. Copy the shape of `src/chapters/caching/` (read all four files first; it is the reference for tone, size and quality).

| File | What it is | Size |
| --- | --- | --- |
| `scenes.ts` | Pictures for the lesson: `export const scenes: Record<string, Scene>`, one per beat | 5 to 8 scenes |
| `lesson.mdx` | The story. Text sits left, the beat's scene fills the right | 700 to 1,100 words |
| `lab.ts` | A small, honest simulation plus missions, tests and questions: `export default lab` | 120 to 260 lines |
| `code.ts` | Snippets for `<CodeTabs>`, as template strings | 2 or 3 languages |

Types: `src/lab/kit.ts` (Lab, Mission, Run) and `src/scene/types.ts` (Scene). Books: `src/lib/books.ts`. Story: `STORY.md`. What the lab should be about: your row in `PLAN.md` and `goal` in `src/lib/curriculum.ts`. The plan is a direction; if a better experiment teaches the idea, build that.

## The lesson

- Open with this chapter's line from `STORY.md`, told as a short scene. **The first beat has no definitions before the trouble.** Each later beat moves the story on by one idea. Finish with what the shop does now.
- `<Beat show="sceneName" title="Heading">` … `</Beat>`, attributes in that order, blank lines around the content. 5 to 8 beats. No `##` headings.
- At least one `<Book id="ddia" ch={5}>` and one `<Real name="…" href="…">`. Two books is better. Named chapters use a string: `ch="Stability Antipatterns"`. Only ids and chapters in `books.ts` exist.
- `<Term is="meaning">word</Term>` for each new word, `<Callout title="…">` for the one rule to remember, `<CodeTabs label="…" tabs={[{ name, lang, code }]} />` once.
- Cover every topic in your checklist, even if some get one sentence. A reader who knew nothing should be able to follow; a reader who knows it should find nothing wrong.

### Truth

- **Books:** say in your own words what that chapter argues or shows, and link it to what just happened in the shop. Never quote. Never give a number, name or example from the book unless you are certain it is there. If you're not sure of a detail, describe the argument instead.
- **Real systems:** open the page you link to (`curl -sL` it and read the relevant part) before you write a claim, and claim only what it says. Same for `sources`: every URL must have answered 200 to you. Prefer the company's own post, the paper or the standard. O'Reilly blocks scripts; don't link there.
- The topic list comes from a repo whose licence forbids adaptations. Use it as a list of topics only. Don't open its text, don't echo its wording or its structure.
- Code must be correct and current, and short enough to read. No invented library functions.

### Language

British spelling, plain words, short sentences, contractions, curly quotes and apostrophes in prose (’ “ ”). Explain by cause and effect. Avoid: em dashes, "not X but Y" flourishes, rhetorical questions as headings, exclamation marks, "simply", "just", "powerful", "seamless", "robust", "leverage", "crucial", "dive in", groups of three for rhythm. Button and task text starts with a verb. Say "reader" for Inkwell's customers.

## Scenes

Canvas is 720 wide and 460 tall (set `h` if you need up to 560). A node covers about 96 × 92 around its centre, more if its name is long. Keep 60 px between nodes that have a labelled link. Lessons crop to what you drew, so spread out and use the height.

- Tones mean something: `ok` healthy, `warn` strained, `bad` broken, `info` the thing to look at, `dim` in the background, plain for the rest. Never decorate with colour, and never let colour be the only signal: say it in a label too.
- One idea per scene. A caption of one or two short sentences says what to see, not what the thing is.
- Pick the form that shows the idea: `nodes` + `links` for parts and traffic, `lanes` for messages over time, `tables` for data, `grids` for slots, blocks, bits or keys, `bars` to compare, `plots` for a curve. Vary them within a chapter. Numbers in scenes must be right; compute them where you can.
- Link labels up to about 20 characters. No label should repeat what the icon already says.

## The lab

**It must be a real model.** State changes only through `step` and `actions`, following stated rules. `view`, `say`, `readouts` and charts only *read* state. If a number is shown, the model produced it. Never script an outcome ("if the fix is on, show success"): the fix must work because the mechanism works, and a half fix must half work. Put the model's assumptions in a comment at the top (rates, delays, sizes), realistic in order of magnitude.

- **Timed labs:** set `dt` (seconds per tick) and `ms` (real time per tick, 60 to 260). A mission should finish within 200 ticks or so. State is copied each tick: keep it small, count things in bulk, and bound every list and queue. Use the `rnd` you are given, never `Math.random` or `Date`.
- **Still labs** (`still: true`): no clock, only actions and settings, with Undo. Right for addressing, normalising, indexing, matching workloads, tracing a protocol message by message. Leave out `step`. Charts are optional.
- `cfg` holds everything the learner can set; each control needs a default there. 3 to 7 controls; hide irrelevant ones with `when`. Actions are things that happen: faults are `tone: 'bad'`. Let people click things in the picture through `act: 'actionId:arg'`, and offer the same with a button or control when it matters. Actions that only make sense by clicking the picture are `hidden: true`. An action may change settings as well as state (`c.start = +arg`), which is how clicking a picture edits the design that Prove grades. `src/chapters/ip/` is the reference for a still lab.
- `view` must stay tidy in *every* state, at both ends of every control. The checker looks for overlaps and things off the canvas.
- `say` is one plain sentence on what is happening now and why. It should change when something interesting happens.
- `readouts`: 3 to 5. `charts`: 0 to 2, `floor` is the smallest top of the axis.

### The four missions

| Step | Job |
| --- | --- |
| explore | Touch the main parts. Learn what the controls do by causing something visible. |
| simulate | A target with a trade-off: smallest, cheapest or fastest that still works. Scale belongs here. |
| break | Cause the failure this chapter is about, on purpose, and see its real cost. |
| fix | The same failure with a design that survives it. The first obvious fix should fall short somewhere. |

Each has `title`, `say` (the shop's situation and what to do, 2 to 4 sentences, `**bold**` for the key point), `setup` (settings and moves run before the learner arrives), 2 to 4 `tasks`, 3 `hints` (a nudge, then a direction, then nearly the answer), `learned` (one or two sentences: the idea, in general terms) and `solve`.

`tasks[].done(h)` looks at history: `h.used('crash')`, `h.held(20, (s, c) => …)`, `h.ever(…)`, `h.s`, `h.c`, `h.t`. Tasks tick when first true and stay ticked. **None may be true when the step opens**, each must be reachable by a learner who takes another route than yours, and one task mustn't make another impossible. `solve` is a list of moves that finishes the mission; "Show me" plays it.

### Prove

`checks(c)` runs the design with `run(lab, c, ticks, [[tick, 'action']], seed)` over 2 or 3 seeds (or computes it, for still labs) and returns 3 to 6 checks with what was measured and what was wanted. It must take well under a second. For a still lab where the answer is a design (which index, which shard key), keep the design in `cfg`, so `c` carries it. `start` must fail. `answer` must pass, and there should be some room around it, unless exactness is the lesson. `wrong` lists 2 to 4 plausible half-fixes, and each must fail for the right reason. Don't let "turn everything on" win: add a cost, latency or memory check so every safeguard has a price.

`questions`: 3 or 4, mixing `choice` (one right; each option's `why` explains, never just "wrong"), `number` (say how the sum goes) and `order`. Test understanding in a new situation, not recall of the text. Put the right option in different positions. `model` is a short written decision in the shop's voice; `checklist` 3 or 4 things a good answer has; `compare` a table of the options with their price.

## Checking your work

```sh
CH=<slug>[,<slug>] pnpm -s labs     # must pass; it runs every mission, both ends of every control, and every wrong design
pnpm -s check                        # types
```

Then look at it (see your brief for the preview script) at desktop and phone width and fix what you would be embarrassed by: text on lines, a picture that says little, a queue that never visibly moves, a mission that finishes before you see anything, controls that seem to do nothing.

## Common mistakes

- `.ts` files that tests load import with relative paths and the `.ts` ending. No enums, no parameter properties.
- `structuredClone` copies state: no functions, classes or Maps shared with config. Plain objects and arrays.
- `poisson(mean, rnd)` for arrivals. For percentiles over a window keep `[value, count]` pairs.
- `h.held(n, …)` counts ticks, not seconds.
- `{` and `<` in MDX text must be escaped or put in backticks.
- The queue that grows for ever: real callers give up. Model that too, and count it.
