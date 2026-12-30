# The story: Inkwell

One small online bookshop, from its first server to the whole planet. Each chapter opens with something going wrong there. The reader meets the idea because the shop needs it.

## People (only these; invent nobody else by name)

- **Mara** (she). Founder. Knows books and customers, asks the blunt question.
- **Theo** (he). First engineer. Quick, optimistic, fixes things and learns what the fix costs.
- **Priya** (she). Joins in chapter 14, from a bank. Careful with data and failure. Do not use her before chapter 14.

Book everyone wants: ***The Salt Orchard*** (£14.99, paperback £9.99). Other shop items: *A Field Guide to Fog*, *Nine Small Rivers*, *The Clockmaker's Daughters-in-Law*. Prices in pounds. Couriers, warehouse in Leeds, second one in Rotterdam (from chapter 13), third in Singapore (from chapter 47).

## Voice

Warm, plain, a little dry. Short scenes: two or three sentences of story, one line of speech at most, then the idea. The story carries the lesson; it never delays it. Problems are ordinary (a sale, a typo, a Friday), never melodrama. No villains, no "suddenly", no cliffhangers. Say what broke and what it cost.

## What goes wrong, chapter by chapter

1 what-is-system-design: one server under Theo's desk runs everything. A newsletter goes out and the shop stops. What gave up first?
2 ip: the office, the warehouse and the shop each used the address range 10.0.0.0/24. Now they must be joined.
3 osi-model: "The site is down." The cable is in, the ping works, the page doesn't load. Where do you look?
4 tcp-and-udp: Mara reads aloud on a live stream. Orders must arrive complete; her voice must arrive now.
5 dns: the shop moves to a new host. Half the readers still go to the old one, all weekend.
6 load-balancing: the second server arrives and nobody has decided who gets which reader. Then one dies on a Saturday.
7 clustering: two machines both believe they are in charge of the stockroom, and both print labels.
8 caching: *The Salt Orchard* wins a prize; 900 readers a second open the same page. (Written.)
9 cdn: readers in Sydney wait three seconds for the cover pictures. Then a wrong cover is stuck everywhere.
10 proxy: slow phones on trains tie up the shop's servers. Also the office wants one way out to the internet.
11 availability: Mara promises a publisher "always open". Theo does the sum: six parts, each up 99.9%.
12 scalability: baskets live in each server's memory, so adding a server empties people's baskets.
13 storage: covers, order files and the database all sit on one disk. It makes a noise.
14 databases-and-dbms: Priya's first day. Orders are in a spreadsheet file two people saved at once.
15 sql-databases: the "my orders" page runs 101 queries and nobody noticed until the anniversary sale.
16 nosql-databases: reviews, baskets, "readers also bought" and clicks all jammed in one shape of table.
17 sql-vs-nosql: Theo wants to move everything to the new thing. Priya asks: which table, and why?
18 replication: a reader posts a review, refreshes, and it's gone. It's on the other copy.
19 indexes: searching by author reads all two million books. One index fixes it; eleven slow every sale.
20 normalization-and-denormalization: a publisher changes its name, and it's spelled three ways across the orders.
21 acid-and-base: a gift card pays for two orders at once. Meanwhile the "readers now" counter is off by four and nobody minds.
22 cap-theorem: the link between Leeds and Rotterdam goes down with one copy of *Fog* left. Sell it?
23 pacelc-theorem: the link is fine now, and checkout is slow because every write waits for Rotterdam.
24 transactions: two readers buy the last signed copy in the same second.
25 distributed-transactions: card charged, stock not reserved, courier booked. Three services, one order. (Lab exists.)
26 sharding: the orders table no longer fits one machine. Split by country? By date? By reader?
27 consistent-hashing: Theo adds a fifth cache and the database falls over. (Lab exists.)
28 database-federation: a yearly report needs orders, reviews and stock, which now live in three databases. One is asleep.
29 n-tier-architecture: the page templates know the database password.
30 message-brokers: an order must tell the warehouse, the mailer and the accounts. The mailer is down, so the order fails.
31 message-queues: one malformed order blocks the warehouse queue for six hours.
32 publish-subscribe: a new "price changed" message goes to nine teams; the slowest one holds up the rest.
33 enterprise-service-bus: every rule in the company ended up in the middle, and only one person dares touch it. (That person is Theo.)
34 monoliths-and-microservices: a change to the gift-wrap page takes the checkout down.
35 event-driven-architecture: "order shipped" arrives before "order paid", and twice.
36 event-sourcing: a reader's points balance is wrong and nobody can say why. Only the final number was kept.
37 cqrs: the bestseller chart recomputes on every sale.
38 api-gateway: the new phone app makes fourteen calls to draw one screen.
39 rest-graphql-grpc: the app, the partners and the warehouse all want different slices of a book.
40 long-polling-websockets-sse: "Where's my parcel?" The page asks every second, for everyone.
41 geohashing-and-quadtrees: find the nearest of 400 collection points, quickly, from a phone.
42 circuit-breaker: the review service gets slow, and checkout freezes waiting for stars.
43 rate-limiting: a price-comparison robot takes 80% of the shop's traffic.
44 idempotency: a reader on a train taps Pay three times.
45 service-discovery: servers now come and go by the minute; the list of addresses is a wiki page.
46 sla-slo-sli: "Is the shop fast?" Mara, Theo and Priya give three answers.
47 disaster-recovery: the Leeds data centre floods. When was the last backup restored, not made?
48 vms-and-containers: "It works on my laptop." It doesn't work in Rotterdam.
49 oauth-2-0-and-oidc: a reading-tracker app asks readers for their Inkwell password.
50 single-sign-on: staff have five passwords, and a former temp can still open the refunds tool.
51 ssl-tls-mtls: the certificate expires on Sunday at 01:00.
52 latency-numbers-and-estimation: Mara wants every book readable online. How many disks is that? How long is a trip to Singapore?
53 load-stress-spike-soak-and-breakpoint-tests: the shop passed its load test and fell over on the ninth day.
54 benchmarks-that-lie: a new library is "ten times faster". The readers disagree.
55 capacity-laws: 8 servers do 8,000 a second, 16 do 11,000. What will 32 do?
56 languages-and-runtimes: rewrite it in Rust? Three small services, three different answers.
57 pools-memory-disk-and-network: every graph is at 40% and the shop is slow.
58 timeouts-retries-and-tail-latency: a two-second hiccup becomes a two-hour outage, and it's the retries.
59 observability: 1 order in 500 fails. No alarm, no error, no idea.
60 chaos-tests-and-safe-deploys: a Friday release reaches every server in ninety seconds.
61 consensus-quorums-and-clocks: two warehouses each hold the lease on the same shelf. Both clocks are "right".
62 the-system-design-interview: Inkwell is hiring. Mara asks a candidate to design a library, and says very little.
63 url-shortener: Inkwell short links printed on bookmarks: `inkw.ll/fog`. They must work for ten years.
64 whatsapp: readers' chat. Messages must arrive in order, even after a week in a tunnel.
65 twitter: the book-club feed. Most members have 40 followers. One novelist has nine million.
66 netflix: audiobooks and author films, played on trains, in Leeds and in Singapore.
67 uber: same-hour courier. Two readers, one van. End the story here: the shop is still a shop.

Chapters from 28 on may refer back in half a sentence ("the cache from the prize week"). Never retell. Never contradict a line above.
