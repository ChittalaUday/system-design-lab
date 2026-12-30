export const GO = `
// Every machine runs this. etcd holds the vote and needs a majority of its own servers.
import "go.etcd.io/etcd/client/v3/concurrency"

func leadStockroom(ctx context.Context, etcd *clientv3.Client, name string) error {
	session, err := concurrency.NewSession(etcd, concurrency.WithTTL(5)) // gone after 5 s of silence
	if err != nil {
		return err
	}
	defer session.Close()

	election := concurrency.NewElection(session, "/stockroom/leader")
	if err := election.Campaign(ctx, name); err != nil { // waits here until it wins
		return err
	}
	term := election.Rev() // grows with every new leader

	for {
		select {
		case <-session.Done():
			return errors.New("lost touch with the others, so I stop")
		case sheet := <-nextSheet:
			if err := printer.Print(ctx, term, sheet); err != nil {
				return err // refused: someone newer is in charge
			}
		}
	}
}`
export const TS = `
import { readFileSync, writeFileSync } from 'node:fs'

// The printer's side. It has no opinion on who leads. It remembers one number.
const FILE = '/var/lib/printer/term'
let highest = Number(readFileSync(FILE, 'utf8'))

export function accept(job: { term: number; labels: string[] }) {
  if (job.term < highest) {
    throw new Error(\`Refused: term \${job.term} is over, \${highest} is in charge\`)
  }
  if (job.term > highest) {
    highest = job.term
    writeFileSync(FILE, String(highest), { flush: true })   // survives a restart
  }
  for (const label of job.labels) print(label)
}`
export const SQL = `
-- No etcd? One database row can decide who leads (PostgreSQL).
-- Each machine runs this every second. One row back means "you're in charge".
UPDATE lease
SET    holder = $1,
       term   = CASE WHEN holder = $1 THEN term ELSE term + 1 END,
       until  = now() + interval '5 seconds'
WHERE  job = 'stockroom'
  AND  (holder = $1 OR until < now())
RETURNING term;

-- Work that lands in the same database can check the term as it writes.
INSERT INTO labels (order_id, term)
SELECT $2::bigint, term FROM lease
WHERE  job = 'stockroom' AND term = $3
FOR SHARE;`
