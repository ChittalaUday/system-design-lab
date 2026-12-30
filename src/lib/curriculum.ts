export type Engine = 'traffic' | 'protocol' | 'structure'
export interface Chapter { n: number; slug: string; title: string; engine: Engine; goal: string }
export interface Part { name: string; story: string; chapters: Chapter[] }

const E = { T: 'traffic', P: 'protocol', S: 'structure' } as const
const part = (name: string, story: string, rows: [number, string, string, keyof typeof E, string][]): Part => ({ name, story, chapters: rows.map(([n, slug, title, e, goal]) => ({ n, slug, title, engine: E[e], goal })) })

export const PARTS: Part[] = [
  part("Start here", "One server under Theo’s desk runs the whole shop. A newsletter goes out, and it stops.", [
    [1, 'what-is-system-design', "What is system design?", 'T', "Find what saturates first; choose the next component"],
  ]),
  part("Networks and scaling", "A second server, then a tenth. A book wins a prize, and 900 readers a second open the same page.", [
    [2, 'ip', "IP", 'S', "Split an address block for 3 zones with room to grow"],
    [3, 'osi-model', "OSI model", 'S', "Name the layer from symptoms alone, in few probes"],
    [4, 'tcp-and-udp', "TCP and UDP", 'P', "Pick a transport for a call, a file and a game; justify it"],
    [5, 'dns', "DNS", 'P', "Migrate a service with TTL planning and no lost traffic"],
    [6, 'load-balancing', "Load balancing", 'T', "Survive losing a server inside the latency target"],
    [7, 'clustering', "Clustering", 'T', "Set failover and quorum so only one node ever leads"],
    [8, 'caching', "Caching", 'T', "Reach a hit rate without letting a hot key expiry kill the database"],
    [9, 'cdn', "CDN", 'T', "Cut origin traffic and ship a new version safely"],
    [10, 'proxy', "Proxy", 'T', "Buffer and terminate at a reverse proxy"],
    [11, 'availability', "Availability", 'T', "Hit 99.99% within a budget, in series and in parallel"],
    [12, 'scalability', "Scalability", 'T', "Go from 1 to N servers by moving state out"],
    [13, 'storage', "Storage", 'S', "Choose RAID level and file, block or object storage per workload"],
  ]),
  part("Data", "Priya joins from a bank. Orders outgrow a spreadsheet, then one machine, then one country.", [
    [14, 'databases-and-dbms', "Databases and DBMS", 'S', "Say which DBMS part prevents each failure"],
    [15, 'sql-databases', "SQL databases", 'T', "Bring one page from 101 queries to 2"],
    [16, 'nosql-databases', "NoSQL databases", 'S', "Match 6 workloads to 6 data models"],
    [17, 'sql-vs-nosql', "SQL vs NoSQL", 'T', "Choose per table and defend it with numbers"],
    [18, 'replication', "Replication", 'T', "Fail over with a stated data-loss limit; read your own writes"],
    [19, 'indexes', "Indexes", 'S', "Hit read and write targets with the fewest indexes"],
    [20, 'normalization-and-denormalization', "Normalization and denormalization", 'S', "Normalize to 3NF, then denormalize one hot read on purpose"],
    [21, 'acid-and-base', "ACID and BASE", 'P', "Pick a model per operation in a bank and a feed"],
    [22, 'cap-theorem', "CAP theorem", 'P', "Keep a system correct or available, and show which was given up"],
    [23, 'pacelc-theorem', "PACELC theorem", 'P', "Trade latency for consistency with quorum settings"],
    [24, 'transactions', "Transactions", 'P', "Choose the weakest isolation level that is still correct"],
    [25, 'distributed-transactions', "Distributed transactions", 'P', "Compare 2PC, 3PC and a saga; write the compensations"],
    [26, 'sharding', "Sharding", 'T', "Choose a shard key, then rebalance under load"],
    [27, 'consistent-hashing', "Consistent hashing", 'S', "Move the fewest keys; tune virtual nodes for even load"],
    [28, 'database-federation', "Database federation", 'T', "Answer a query with partial failure handled"],
  ]),
  part("Architecture and communication", "The shop becomes many small services that have to talk to each other, and don’t always.", [
    [29, 'n-tier-architecture', "N-tier architecture", 'T', "Scale and isolate only the tier that needs it"],
    [30, 'message-brokers', "Message brokers", 'T', "Choose a queue or a log for 4 cases"],
    [31, 'message-queues', "Message queues", 'T', "Add dead-letter queue and backpressure; bound the lag"],
    [32, 'publish-subscribe', "Publish-subscribe", 'T', "Isolate subscribers; filter the fanout"],
    [33, 'enterprise-service-bus', "Enterprise service bus", 'T', "Move logic out of the bus"],
    [34, 'monoliths-and-microservices', "Monoliths and microservices", 'T', "Draw service boundaries that survive one service failing"],
    [35, 'event-driven-architecture', "Event-driven architecture", 'T', "Keep order per key; make handling safe to repeat"],
    [36, 'event-sourcing', "Event sourcing", 'P', "Rebuild state by replay; add snapshots"],
    [37, 'cqrs', "CQRS", 'P', "Set and meet a staleness limit"],
    [38, 'api-gateway', "API gateway", 'T', "Aggregate calls, add limits, split per frontend"],
    [39, 'rest-graphql-grpc', "REST, GraphQL, gRPC", 'P', "Choose per client on bytes, round trips and evolution"],
    [40, 'long-polling-websockets-sse', "Long polling, WebSockets, SSE", 'P', "Support 1M listeners within a memory budget"],
  ]),
  part("Reliability and security", "A slow review service freezes the checkout. A reader taps Pay three times. A data centre floods.", [
    [41, 'geohashing-and-quadtrees', "Geohashing and quadtrees", 'S', "Find nearest drivers correctly with few cell reads"],
    [42, 'circuit-breaker', "Circuit breaker", 'T', "Tune thresholds so it opens fast and does not flap"],
    [43, 'rate-limiting', "Rate limiting", 'T', "Pick from 5 algorithms; hold a limit across nodes"],
    [44, 'idempotency', "Idempotency", 'P', "Charge exactly once under retries"],
    [45, 'service-discovery', "Service discovery", 'T', "Route around dead instances within a time limit"],
    [46, 'sla-slo-sli', "SLA, SLO, SLI", 'T', "Define an SLI and an alert that catches both"],
    [47, 'disaster-recovery', "Disaster recovery", 'T', "Meet RTO and RPO at the lowest cost"],
    [48, 'vms-and-containers', "VMs and containers", 'T', "Pack workloads; choose isolation per workload"],
    [49, 'oauth-2-0-and-oidc', "OAuth 2.0 and OIDC", 'P', "Play the attacker, then close each hole"],
    [50, 'single-sign-on', "Single sign-on", 'P', "Design login and logout across 3 apps"],
    [51, 'ssl-tls-mtls', "SSL, TLS, mTLS", 'P', "Repair the trust chain; add mutual TLS inside"],
  ]),
  part("Performance and scale lab", "It passed the load test and fell over on the ninth day. Find out why, with numbers.", [
    [52, 'latency-numbers-and-estimation', "Latency numbers and estimation", 'S', "Size traffic, storage and bandwidth within 2x"],
    [53, 'load-stress-spike-soak-and-breakpoint-tests', "Load, stress, spike, soak and breakpoint tests", 'T', "Choose the test that exposes each of 5 hidden faults"],
    [54, 'benchmarks-that-lie', "Benchmarks that lie", 'T', "Find the real p99 that the report hid"],
    [55, 'capacity-laws', "Capacity laws", 'T', "Fit a scaling curve and predict the limit before testing it"],
    [56, 'languages-and-runtimes', "Languages and runtimes", 'T', "Choose a runtime per workload, then say when it does not matter"],
    [57, 'pools-memory-disk-and-network', "Pools, memory, disk and network", 'T', "Find the bottleneck among 6 similar-looking causes"],
    [58, 'timeouts-retries-and-tail-latency', "Timeouts, retries and tail latency", 'T', "Escape it with backoff, jitter, budgets and load shedding"],
    [59, 'observability', "Observability", 'T', "Name the root cause using few queries"],
    [60, 'chaos-tests-and-safe-deploys', "Chaos tests and safe deploys", 'T', "Limit harm with canary, rollback and blast-radius rules"],
    [61, 'consensus-quorums-and-clocks', "Consensus, quorums and clocks", 'P', "Elect safely; explain why a majority is needed"],
  ]),
  part("Design whole systems", "Short links, reader chat, a book-club feed, audiobooks and a courier in the same hour.", [
    [62, 'the-system-design-interview', "The system design interview", 'S', "Ask the questions that change the design"],
    [63, 'url-shortener', "URL shortener", 'T', "Redirect inside the target at 100:1 reads to writes"],
    [64, 'whatsapp', "WhatsApp", 'T', "Deliver every message, in order, to offline users too"],
    [65, 'twitter', "Twitter", 'T', "Mix push and pull for the feed"],
    [66, 'netflix', "Netflix", 'T', "Process and stream worldwide inside a bandwidth budget"],
    [67, 'uber', "Uber", 'T', "Match riders without double-booking a driver"],
  ]),
]
export const CHAPTERS = PARTS.flatMap(p => p.chapters)
export const partOf = (slug: string) => PARTS.find(p => p.chapters.some(c => c.slug === slug))!
