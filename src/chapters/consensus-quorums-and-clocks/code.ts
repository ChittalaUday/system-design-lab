export const TS = `
// One voter. term and votedFor are written to disk before any answer is sent.
let term = 0, votedFor: string | null = null, promisedUntil = 0
const LEASE = 2500                                  // milliseconds

export async function askedForVote(candidate: string, t: number) {
  if (performance.now() < promisedUntil) return { yes: false, term }  // still backing the leader
  if (t < term) return { yes: false, term }         // an old election
  if (t > term) { term = t; votedFor = null }       // a new one: my vote is free
  if (votedFor !== null && votedFor !== candidate) return { yes: false, term }
  votedFor = candidate
  await saveToDisk({ term, votedFor })              // a restart must not vote twice
  return { yes: true, term: t }
}

export async function heardFromLeader(t: number) {
  if (t < term) return { yes: false, term }         // tell it that it's out of date
  if (t > term) { term = t; votedFor = null; await saveToDisk({ term, votedFor }) }
  promisedUntil = performance.now() + LEASE         // a clock that never jumps back
  return { yes: true, term: t }
}`
export const GO = `
// In practice: let etcd run the votes. The library is go.etcd.io/etcd/client/v3/concurrency.
func leadShelf(ctx context.Context, cli *clientv3.Client, me string) error {
	session, err := concurrency.NewSession(cli, concurrency.WithTTL(10)) // a 10 s lease
	if err != nil {
		return err
	}
	defer session.Close()

	election := concurrency.NewElection(session, "/shelf/14")
	if err := election.Campaign(ctx, me); err != nil { // waits until we lead
		return err
	}
	token := election.Rev() // grows with every new leader: our fencing token

	for {
		select {
		case <-session.Done(): // the lease is gone
			return errors.New("no longer the holder")
		case order := <-orders:
			if err := pack(ctx, order, token); err != nil {
				return err
			}
		}
	}
}`
export const SQL = `
-- The shelf's own rule, checked where the data is changed.
-- $1 is the token sent along with the write.
UPDATE shelves
SET    copies = copies - 1,
       newest_token = $1
WHERE  id = 14
  AND  newest_token <= $1     -- refuse anything from an older holder
  AND  copies > 0;
-- 0 rows changed: this holder is out of date, or the shelf is empty. Stop and find out.`
