# System design, learned by breaking it: build plan

Status: **all 67 chapters are built.** One story, the bookshop Inkwell, runs through them. Each lesson cites a well-known book and a real company. `AUTHORING.md` explains how a chapter is made and `STORY.md` holds the story.

Live at <https://chittalauday.github.io/system-design-lab/>.

Run it: `pnpm install`, then `pnpm dev`. Checks: `pnpm test` (all tests), `pnpm labs` (chapters only), `pnpm check`, `pnpm build`.

## What exists

| Area | Built | Left out for now |
| --- | --- | --- |
| Shell | Sidebar, top bar, breadcrumbs, command palette, tabs, focus mode, light and dark | Profile menu (there are no accounts) |
| Lesson | Story text on the left, a live picture for each step on the right, books, companies, code tabs, callouts, term popovers | Monaco editor: no chapter needs editable code yet |
| Lab kit | `src/lab/`: a chapter is data plus pure functions, and gets playback, rewind, "Show me", grading and automatic checks | |
| Canvas | React Flow nodes, links, inspector, minimap, undo and redo, live requests | Resizable panels |
| Simulation | Play, pause, step, rewind, speed, faults, metrics, request tracer, timeline, design comparison, cost | Shareable URLs. Scale and runtimes are taught in chapters 52 to 57, not as controls in every lab |
| Challenge | Choice, number and ordering questions, hints, tests, decision record, model answer, solution table | |
| Rewards | Points, levels, 11 badges, a tower per chapter | |
| Figures | Three of our own, made with the Hairline skill: pistons, strongbox, carousel | The other chapters use the shared scene drawings |

Not started: the open sandbox, and the `bench/` folder of measured runtimes. Runtime figures in chapter 56 are labelled estimates.

Still to verify: book summaries were mostly written from memory, and most lesson code samples have not been run.

## Ground rules

- **Syllabus:** all 57 topics in [karanpratapsingh/system-design](https://github.com/karanpratapsingh/system-design), plus 10 added chapters.
- **Licence:** that repo is CC BY-NC-ND 4.0, which does not allow sharing adapted versions. We use it as a topic checklist only. All text, diagrams, simulations and questions are written new, with a credit and link.
- **Hairline:** `@lucasmarkes/hairline` is MIT. Its `hairline-create` skill was used to draw our own figures in `src/figures/`, which carry its drawing kernel and licence notice.
- **Out of scope:** accounts, payments, backend, CMS, analytics. Progress and rewards live in the browser.

## The loop, in every chapter

| Step | What the learner does | What makes it real |
| --- | --- | --- |
| Understand | Reads a short visual explanation | The diagram is the live simulation at rest, not a picture |
| Explore | Changes configuration | Every control changes the model, never just the drawing |
| Simulate | Runs traffic, moves up the scale ladder | p50/p99, errors, throughput, saturation and cost, live |
| Break | Injects a fault | Crash, slowness, packet loss, partition, overload, bad config |
| Fix | Diagnoses, then changes the design | More than one fix can work; the first obvious one is often not enough |
| Prove | Passes a target, answers a question, writes the decision | Graded by hidden runs with different random seeds |

**What is graded.** Designs are checked by simulation, and multiple-choice and numeric answers are checked exactly. Written explanations are not machine-graded: the learner writes a short decision record, then compares it with a model answer and a checklist.

## How the labs run

Sixty-four chapters use the lab kit. Load balancing, distributed transactions and consistent hashing have their own engines, one of each kind below.

- **T, traffic:** a discrete-event simulator. Requests, queues, workers, caches, databases, regions.
- **P, protocol:** actors, messages and clocks on a timeline. Step, rewind, drop or delay any message, partition any link.
- **S, structure:** direct-manipulation data structures. Trees, rings, grids, tables, packets.

## Stack

| Part | Choice | Why |
| --- | --- | --- |
| Site | Astro, static output, MDX chapters | Text pages ship almost no JavaScript; labs load only when needed |
| Labs | React + TypeScript islands, Zustand | Good fit for stateful controls |
| Interface | Tailwind, shadcn/ui on Radix, Lucide, Geist | Accessible parts we own and can edit |
| Architecture canvas | React Flow | Dragging, connecting, selection and keyboard support |
| Simulation | Plain TypeScript in a Web Worker, seeded | Same seed gives the same run, so results are repeatable and testable |
| Drawing | Canvas 2D for requests and ring keys, SVG for parts and charts | Many moving dots stay cheap; every control is still real HTML |
| Motion | CSS and the canvas loop | No animation library needed |
| Progress | `localStorage` (designs shareable by URL later) | No backend |

Measured in Node on this Mac: a prototype engine ran about 14 million events per second and matched queueing theory (mean time 0.0499 s against 0.0500 s predicted). The full engine does more work per request, so expect less.

**Performance budgets:** 60 fps with 200 nodes; compressed JavaScript under 150 KB for a lesson and 300 KB for a lab (measured: 147 KB, and 182 to 288 KB; React Flow is most of the largest); nothing runs off screen; reduced-motion is respected.

## Scale and language as controls

- **Scale ladder:** 100 → 10K → 1M → 100M users on the same design. Above what can be simulated request by request, we simulate a slice of the fleet with the same slice of the traffic. Shared parts such as a primary database keep a proportional share of capacity. The screen says when this is happening.
- **Runtime profile:** Node.js, Python, Go, Java, Rust. Each profile sets the concurrency model, CPU cost per request, memory per connection, garbage-collection pauses and cold start.
- **Honest numbers:** profiles start as labelled estimates. A `bench/` folder holds the same small service in each language and a load script, so the profiles can be replaced by measured values.
- **Other factors:** CPU-bound or I/O-bound work, pool sizes, payload size, network distance, disk type, cache hit rate, read/write mix, traffic shape, cost.

## Chapters

### Start here

| # | Chapter | Lab | Break | Fix and prove |
| --- | --- | --- | --- | --- |
| 1 | What is system design? | T | One server, traffic doubles every 10 s | Find what saturates first; choose the next component |

### Part 1: Networks and scaling

| # | Chapter | Lab | Break | Fix and prove |
| --- | --- | --- | --- | --- |
| 2 | IP | S | Overlapping subnets, exhausted addresses, private host exposed | Split an address block for 3 zones with room to grow |
| 3 | OSI model | S | Fault hidden at one of 7 layers | Name the layer from symptoms alone, in few probes |
| 4 | TCP and UDP | P | Packet loss and reordering | Pick a transport for a call, a file and a game; justify it |
| 5 | DNS | P | Stale record after a move; resolver outage | Migrate a service with TTL planning and no lost traffic |
| 6 | Load balancing | T | Server dies, server slows down | Survive losing a server inside the latency target |
| 7 | Clustering | T | Active node dies; split brain | Set failover and quorum so only one node ever leads |
| 8 | Caching | T | Cold cache, stampede, stale reads | Reach a hit rate without letting a hot key expiry kill the database |
| 9 | CDN | T | Origin overload, stale asset after deploy | Cut origin traffic and ship a new version safely |
| 10 | Proxy | T | Slow clients hold every backend connection | Buffer and terminate at a reverse proxy |
| 11 | Availability | T | Parts fail at their real rates | Hit 99.99% within a budget, in series and in parallel |
| 12 | Scalability | T | Vertical limit reached; sticky session lost | Go from 1 to N servers by moving state out |
| 13 | Storage | S | Disk failure during a rebuild | Choose RAID level and file, block or object storage per workload |

### Part 2: Data

| # | Chapter | Lab | Break | Fix and prove |
| --- | --- | --- | --- | --- |
| 14 | Databases and DBMS | S | Conflicting writes without a DBMS | Say which DBMS part prevents each failure |
| 15 | SQL databases | T | N+1 queries; stale materialized view | Bring one page from 101 queries to 2 |
| 16 | NoSQL databases | S | Access pattern that a model cannot serve | Match 6 workloads to 6 data models |
| 17 | SQL vs NoSQL | T | Same workload on both, growing | Choose per table and defend it with numbers |
| 18 | Replication | T | Replica lag; primary dies with unsent writes | Fail over with a stated data-loss limit; read your own writes |
| 19 | Indexes | S | Full scans; too many indexes slow writes | Hit read and write targets with the fewest indexes |
| 20 | Normalization and denormalization | S | Update, insert and delete anomalies | Normalize to 3NF, then denormalize one hot read on purpose |
| 21 | ACID and BASE | P | Crash in the middle of a transfer | Pick a model per operation in a bank and a feed |
| 22 | CAP theorem | P | Cut the link between two regions | Keep a system correct or available, and show which was given up |
| 23 | PACELC theorem | P | No partition, only distance | Trade latency for consistency with quorum settings |
| 24 | Transactions | P | Dirty read, lost update, deadlock | Choose the weakest isolation level that is still correct |
| 25 | Distributed transactions | P | Coordinator dies between prepare and commit | Compare 2PC, 3PC and a saga; write the compensations |
| 26 | Sharding | T | Celebrity key makes a hot shard | Choose a shard key, then rebalance under load |
| 27 | Consistent hashing | S | Add and remove nodes with `hash % N` | Move the fewest keys; tune virtual nodes for even load |
| 28 | Database federation | T | Cross-database join; one source is down | Answer a query with partial failure handled |

### Part 3: Architecture and communication

| # | Chapter | Lab | Break | Fix and prove |
| --- | --- | --- | --- | --- |
| 29 | N-tier architecture | T | One tier saturates the others | Scale and isolate only the tier that needs it |
| 30 | Message brokers | T | Consumer offline; replay needed | Choose a queue or a log for 4 cases |
| 31 | Message queues | T | Poison message; consumer slower than producer | Add dead-letter queue and backpressure; bound the lag |
| 32 | Publish-subscribe | T | One slow subscriber; duplicate delivery | Isolate subscribers; filter the fanout |
| 33 | Enterprise service bus | T | The bus becomes the single point of failure | Move logic out of the bus |
| 34 | Monoliths and microservices | T | Distributed monolith: chain of synchronous calls | Draw service boundaries that survive one service failing |
| 35 | Event-driven architecture | T | Lost and out-of-order events | Keep order per key; make handling safe to repeat |
| 36 | Event sourcing | P | Corrupt state; schema change | Rebuild state by replay; add snapshots |
| 37 | CQRS | P | Read model falls behind | Set and meet a staleness limit |
| 38 | API gateway | T | Gateway overload; chatty mobile client | Aggregate calls, add limits, split per frontend |
| 39 | REST, GraphQL, gRPC | P | Over-fetching, N+1 resolvers, breaking change | Choose per client on bytes, round trips and evolution |
| 40 | Long polling, WebSockets, SSE | P | Reconnect storm; dead connections | Support 1M listeners within a memory budget |

### Part 4: Reliability and security

| # | Chapter | Lab | Break | Fix and prove |
| --- | --- | --- | --- | --- |
| 41 | Geohashing and quadtrees | S | Neighbour across a cell edge; dense city | Find nearest drivers correctly with few cell reads |
| 42 | Circuit breaker | T | Slow dependency drags everything down | Tune thresholds so it opens fast and does not flap |
| 43 | Rate limiting | T | Burst at a window edge; race between nodes | Pick from 5 algorithms; hold a limit across nodes |
| 44 | Idempotency | P | Response lost after the card is charged | Charge exactly once under retries |
| 45 | Service discovery | T | Stale registry entry; registry down | Route around dead instances within a time limit |
| 46 | SLA, SLO, SLI | T | Slow burn and fast burn of the error budget | Define an SLI and an alert that catches both |
| 47 | Disaster recovery | T | Whole region lost | Meet RTO and RPO at the lowest cost |
| 48 | VMs and containers | T | Noisy neighbour; slow scale-up | Pack workloads; choose isolation per workload |
| 49 | OAuth 2.0 and OIDC | P | Stolen code, missing state, leaked token | Play the attacker, then close each hole |
| 50 | Single sign-on | P | Identity provider down; session after offboarding | Design login and logout across 3 apps |
| 51 | SSL, TLS, mTLS | P | Expired certificate, man in the middle | Repair the trust chain; add mutual TLS inside |

### Part 5: Performance and scale lab (added)

| # | Chapter | Lab | Break | Fix and prove |
| --- | --- | --- | --- | --- |
| 52 | Latency numbers and estimation | S | Estimate that is wrong by 1000x | Size traffic, storage and bandwidth within 2x |
| 53 | Load, stress, spike, soak and breakpoint tests | T | A leak only a soak test finds | Choose the test that exposes each of 5 hidden faults |
| 54 | Benchmarks that lie | T | Averages; closed-loop load; coordinated omission | Find the real p99 that the report hid |
| 55 | Capacity laws | T | Past the peak, more nodes make it slower | Fit a scaling curve and predict the limit before testing it |
| 56 | Languages and runtimes | T | Blocked event loop, GC pause, thread exhaustion | Choose a runtime per workload, then say when it does not matter |
| 57 | Pools, memory, disk and network | T | Pool too small, then too large | Find the bottleneck among 6 similar-looking causes |
| 58 | Timeouts, retries and tail latency | T | Retry storm that continues after the fault is gone | Escape it with backoff, jitter, budgets and load shedding |
| 59 | Observability | T | Unknown fault, only metrics, logs and traces | Name the root cause using few queries |
| 60 | Chaos tests and safe deploys | T | Bad release | Limit harm with canary, rollback and blast-radius rules |
| 61 | Consensus, quorums and clocks | P | Leader isolated; clocks disagree | Elect safely; explain why a majority is needed |

### Part 6: Design whole systems

Each one goes requirements → estimate → data model → API → design → scale ladder → surprise failures.

| # | Chapter | Lab | Break | Prove |
| --- | --- | --- | --- | --- |
| 62 | The system design interview | S | Vague brief | Ask the questions that change the design |
| 63 | URL shortener | T | Key collisions; viral link | Redirect inside the target at 100:1 reads to writes |
| 64 | WhatsApp | T | Chat server dies with messages in flight | Deliver every message, in order, to offline users too |
| 65 | Twitter | T | Celebrity posts to 50M followers | Mix push and pull for the feed |
| 66 | Netflix | T | Encoder backlog; release-night peak | Process and stream worldwide inside a bandwidth budget |
| 67 | Uber | T | Stadium empties; location updates flood in | Match riders without double-booking a driver |

After chapter 67, an **open sandbox** offers every component, every fault and a blank canvas.

## What's next

1. Check the book summaries against the books, and run the code samples.
2. Measure the runtimes in `bench/` and replace the estimates.
3. The open sandbox.

## Checks before a chapter counts as done

- The engine matches known queueing formulas.
- The broken design fails its target, the reference fix passes it, and the tempting partial fix still fails, across 20 seeds.
- The whole loop is played through in a real browser, by keyboard as well as mouse, in light, dark and phone layouts.
- Frame rate and page weight are within budget.
- Facts are checked against primary sources, listed at the end of the chapter.
