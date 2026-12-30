# System Design Lab

Learn system design by breaking it. 67 chapters, each with an illustrated lesson, a simulation to run, break and fix, and a graded design at the end. One story, the online bookshop Inkwell, runs through all of them.

Every chapter has six steps: **Understand, Explore, Simulate, Break, Fix, Prove.** Progress stays in the browser. There are no accounts and no backend.

## Run it

Needs Node 24 and pnpm.

```sh
pnpm install
pnpm dev      # local site
pnpm test     # every engine and chapter
pnpm check    # types
pnpm build    # static site in dist/
```

## Find your way round

- `src/chapters/<slug>/`: one folder per chapter (lesson, pictures, lab, code samples)
- `src/lab/`: the kit that runs a chapter's lab
- `src/scene/`: the drawings
- [AUTHORING.md](AUTHORING.md): how to write a chapter
- [PLAN.md](PLAN.md): what's built and what isn't

Numbers in the labs are round teaching figures, not measurements.

## Credits

The list of topics follows [karanpratapsingh/system-design](https://github.com/karanpratapsingh/system-design) (CC BY-NC-ND 4.0). It was used as a checklist only; the text, pictures, simulations and questions here are new. Some figures use [Hairline](https://github.com/lucasmarkes/hairline) (MIT, notice in `src/figures/LICENSE-hairline`).
