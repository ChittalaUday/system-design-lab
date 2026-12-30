<div align="center">

# System Design Lab

**Learn how systems work by breaking them.**

67 interactive chapters. Crash a server, cut a cable, lose a message,<br>then work out what happened and design something that survives it.

[![Test and publish](https://github.com/ChittalaUday/system-design-lab/actions/workflows/pages.yml/badge.svg)](https://github.com/ChittalaUday/system-design-lab/actions/workflows/pages.yml)
![Chapters: 67](https://img.shields.io/badge/chapters-67-0071e3)
![Astro](https://img.shields.io/badge/Astro-7-0071e3?logo=astro&logoColor=white)
![React](https://img.shields.io/badge/React-19-0071e3?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-0071e3?logo=typescript&logoColor=white)

### [Open the live site →](https://chittalauday.github.io/system-design-lab/)

<a href="https://chittalauday.github.io/system-design-lab/learn/clustering#break">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/lab-dark.png">
  <img src="docs/lab-light.png" width="900" alt="The clustering lab. The cable between two machines is cut, both believe they are in charge, and the shared printer has printed 37 labels twice.">
</picture>
</a>

<sub>Split brain, caused by you. Nothing has crashed, and every other label is printed twice.</sub>

</div>

## Why this exists

Most system design material asks you to memorise boxes and arrows. Here the boxes run. Change a timeout and watch the queue grow. Take the obvious fix and see why it isn't enough.

One story ties the course together: **Inkwell**, an online bookshop that starts as one server under a desk and ends up on three continents. Every chapter opens with something going wrong there.

## Six steps in every chapter

| | Step | What you do |
| :-: | --- | --- |
| 1 | **Understand** | Read a short illustrated story. The picture changes as you scroll. |
| 2 | **Explore** | Change the settings and see what each one does. |
| 3 | **Simulate** | Put load on the system and meet a target. |
| 4 | **Break** | Cause the failure yourself. |
| 5 | **Fix** | Find the cause, then change the design. |
| 6 | **Prove** | Your design faces hidden tests. Then answer questions and compare your decision with a model answer. |

Stuck? Every kit-built lab has a **Show me** button that plays one way through and lets you take over at any point.

## What it looks like

| A lesson | A lab |
| :-: | :-: |
| [![The CDN lesson: story on the left, a diagram of outdated copies on the right](docs/lesson.png)](https://chittalauday.github.io/system-design-lab/learn/cdn) | [![The load balancing lab: requests flowing from users to three servers](docs/traffic.png)](https://chittalauday.github.io/system-design-lab/learn/load-balancing#break) |
| Text on the left, a picture for every step on the right | Live requests, faults, metrics and rewind |

- **Real simulations.** The picture, charts and grades all come from the same model. The same seed always gives the same run, so you can rewind time.
- **Books and practice.** Lessons point to well-known books, such as *Designing Data-Intensive Applications* and *Release It!*, and to how real companies met the problem.
- **Rewards.** Points, badges and a tower for each chapter you finish.
- **For everyone.** Works by keyboard and on phones, in light and dark, and respects reduced motion.
- **Private.** No account, no backend, no tracking. Progress stays in your browser.

## The course

| Part | Chapters | |
| --- | :-: | --- |
| **Start here** | 1 | [What is system design?](https://chittalauday.github.io/system-design-lab/learn/what-is-system-design) |
| **Networks and scaling** | 12 | [IP](https://chittalauday.github.io/system-design-lab/learn/ip) · [OSI model](https://chittalauday.github.io/system-design-lab/learn/osi-model) · [TCP and UDP](https://chittalauday.github.io/system-design-lab/learn/tcp-and-udp) · [DNS](https://chittalauday.github.io/system-design-lab/learn/dns) · [Load balancing](https://chittalauday.github.io/system-design-lab/learn/load-balancing) · [Clustering](https://chittalauday.github.io/system-design-lab/learn/clustering) · [Caching](https://chittalauday.github.io/system-design-lab/learn/caching) · [CDN](https://chittalauday.github.io/system-design-lab/learn/cdn) · [Proxy](https://chittalauday.github.io/system-design-lab/learn/proxy) · [Availability](https://chittalauday.github.io/system-design-lab/learn/availability) · [Scalability](https://chittalauday.github.io/system-design-lab/learn/scalability) · [Storage](https://chittalauday.github.io/system-design-lab/learn/storage) |
| **Data** | 15 | [Databases and DBMS](https://chittalauday.github.io/system-design-lab/learn/databases-and-dbms) · [SQL databases](https://chittalauday.github.io/system-design-lab/learn/sql-databases) · [NoSQL databases](https://chittalauday.github.io/system-design-lab/learn/nosql-databases) · [SQL vs NoSQL](https://chittalauday.github.io/system-design-lab/learn/sql-vs-nosql) · [Replication](https://chittalauday.github.io/system-design-lab/learn/replication) · [Indexes](https://chittalauday.github.io/system-design-lab/learn/indexes) · [Normalization and denormalization](https://chittalauday.github.io/system-design-lab/learn/normalization-and-denormalization) · [ACID and BASE](https://chittalauday.github.io/system-design-lab/learn/acid-and-base) · [CAP theorem](https://chittalauday.github.io/system-design-lab/learn/cap-theorem) · [PACELC theorem](https://chittalauday.github.io/system-design-lab/learn/pacelc-theorem) · [Transactions](https://chittalauday.github.io/system-design-lab/learn/transactions) · [Distributed transactions](https://chittalauday.github.io/system-design-lab/learn/distributed-transactions) · [Sharding](https://chittalauday.github.io/system-design-lab/learn/sharding) · [Consistent hashing](https://chittalauday.github.io/system-design-lab/learn/consistent-hashing) · [Database federation](https://chittalauday.github.io/system-design-lab/learn/database-federation) |
| **Architecture and communication** | 12 | [N-tier architecture](https://chittalauday.github.io/system-design-lab/learn/n-tier-architecture) · [Message brokers](https://chittalauday.github.io/system-design-lab/learn/message-brokers) · [Message queues](https://chittalauday.github.io/system-design-lab/learn/message-queues) · [Publish-subscribe](https://chittalauday.github.io/system-design-lab/learn/publish-subscribe) · [Enterprise service bus](https://chittalauday.github.io/system-design-lab/learn/enterprise-service-bus) · [Monoliths and microservices](https://chittalauday.github.io/system-design-lab/learn/monoliths-and-microservices) · [Event-driven architecture](https://chittalauday.github.io/system-design-lab/learn/event-driven-architecture) · [Event sourcing](https://chittalauday.github.io/system-design-lab/learn/event-sourcing) · [CQRS](https://chittalauday.github.io/system-design-lab/learn/cqrs) · [API gateway](https://chittalauday.github.io/system-design-lab/learn/api-gateway) · [REST, GraphQL, gRPC](https://chittalauday.github.io/system-design-lab/learn/rest-graphql-grpc) · [Long polling, WebSockets, SSE](https://chittalauday.github.io/system-design-lab/learn/long-polling-websockets-sse) |
| **Reliability and security** | 11 | [Geohashing and quadtrees](https://chittalauday.github.io/system-design-lab/learn/geohashing-and-quadtrees) · [Circuit breaker](https://chittalauday.github.io/system-design-lab/learn/circuit-breaker) · [Rate limiting](https://chittalauday.github.io/system-design-lab/learn/rate-limiting) · [Idempotency](https://chittalauday.github.io/system-design-lab/learn/idempotency) · [Service discovery](https://chittalauday.github.io/system-design-lab/learn/service-discovery) · [SLA, SLO, SLI](https://chittalauday.github.io/system-design-lab/learn/sla-slo-sli) · [Disaster recovery](https://chittalauday.github.io/system-design-lab/learn/disaster-recovery) · [VMs and containers](https://chittalauday.github.io/system-design-lab/learn/vms-and-containers) · [OAuth 2.0 and OIDC](https://chittalauday.github.io/system-design-lab/learn/oauth-2-0-and-oidc) · [Single sign-on](https://chittalauday.github.io/system-design-lab/learn/single-sign-on) · [SSL, TLS, mTLS](https://chittalauday.github.io/system-design-lab/learn/ssl-tls-mtls) |
| **Performance and scale lab** | 10 | [Latency numbers and estimation](https://chittalauday.github.io/system-design-lab/learn/latency-numbers-and-estimation) · [Load, stress, spike, soak and breakpoint tests](https://chittalauday.github.io/system-design-lab/learn/load-stress-spike-soak-and-breakpoint-tests) · [Benchmarks that lie](https://chittalauday.github.io/system-design-lab/learn/benchmarks-that-lie) · [Capacity laws](https://chittalauday.github.io/system-design-lab/learn/capacity-laws) · [Languages and runtimes](https://chittalauday.github.io/system-design-lab/learn/languages-and-runtimes) · [Pools, memory, disk and network](https://chittalauday.github.io/system-design-lab/learn/pools-memory-disk-and-network) · [Timeouts, retries and tail latency](https://chittalauday.github.io/system-design-lab/learn/timeouts-retries-and-tail-latency) · [Observability](https://chittalauday.github.io/system-design-lab/learn/observability) · [Chaos tests and safe deploys](https://chittalauday.github.io/system-design-lab/learn/chaos-tests-and-safe-deploys) · [Consensus, quorums and clocks](https://chittalauday.github.io/system-design-lab/learn/consensus-quorums-and-clocks) |
| **Design whole systems** | 6 | [The system design interview](https://chittalauday.github.io/system-design-lab/learn/the-system-design-interview) · [URL shortener](https://chittalauday.github.io/system-design-lab/learn/url-shortener) · [WhatsApp](https://chittalauday.github.io/system-design-lab/learn/whatsapp) · [Twitter](https://chittalauday.github.io/system-design-lab/learn/twitter) · [Netflix](https://chittalauday.github.io/system-design-lab/learn/netflix) · [Uber](https://chittalauday.github.io/system-design-lab/learn/uber) |

## Run it locally

You need [Node.js 24](https://nodejs.org) and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/ChittalaUday/system-design-lab.git
cd system-design-lab
pnpm install
pnpm dev
```

Then open <http://localhost:4321>.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the site locally |
| `pnpm test` | Tests the engines and every chapter |
| `pnpm labs` | Tests the chapters only. `CH=caching,dns pnpm labs` picks some. |
| `pnpm check` | Checks types |
| `pnpm build` | Builds the static site into `dist/` |

## How it's built

Static pages from **Astro** and MDX. Labs are **React** islands that load only when you open them. **Tailwind** and **shadcn/ui** for the interface, **React Flow** for the load balancing canvas.

```text
src/
├── chapters/<slug>/   one folder per chapter: lesson, pictures, lab, code samples
├── lab/               the kit that runs a lab, and the checks every chapter must pass
├── scene/             draws every diagram from plain data
├── simulation/        the engines behind the three custom labs
├── figures/           animated line figures made with Hairline
├── components/        interface parts
└── lib/               curriculum, books and progress
```

A chapter made with the kit is data plus a few pure functions: how the system starts, what one tick does and how to draw it. The kit adds playback, rewind, missions, grading and "Show me". The tests then play each chapter's own solution, and check that a poor design fails and the model answer passes.

Every push to `main` is type-checked, tested and published to GitHub Pages.

## Contributing

Corrections are welcome, above all where a fact, a book summary or a code sample is wrong. [Open an issue](https://github.com/ChittalaUday/system-design-lab/issues) and say which chapter.

- [AUTHORING.md](AUTHORING.md): how to write a chapter
- [STORY.md](STORY.md): the people and events at Inkwell
- [PLAN.md](PLAN.md): what's built and what isn't

## Good to know

- Speeds, prices and capacities in the labs are round teaching figures, not measurements.
- Book summaries are paraphrased and mostly written from memory. Read the books.
- Most code samples in the lessons haven't been run. Treat them as illustrations.

## Credits

- The list of topics follows [karanpratapsingh/system-design](https://github.com/karanpratapsingh/system-design) (CC BY-NC-ND 4.0). It served as a checklist only. The text, pictures, simulations and questions here are new.
- Animated figures use [Hairline](https://github.com/lucasmarkes/hairline) by Lucas Markes (MIT, [notice](src/figures/LICENSE-hairline)).
