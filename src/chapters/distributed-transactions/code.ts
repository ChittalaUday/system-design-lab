export const TS = `
interface Step { name: string; run(orderId: string): Promise<void>; undo?(orderId: string): Promise<void> }

// The log is a table. Writing to it before moving on is what lets another
// machine pick the order up after a crash.
export async function runSaga(orderId: string, steps: Step[], log: SagaLog) {
  const done = await log.finishedSteps(orderId)
  try {
    for (const step of steps) {
      if (done.includes(step.name)) continue
      await retry(() => step.run(orderId))     // must be safe to repeat
      await log.finished(orderId, step.name)
      done.push(step.name)
    }
  } catch (refused) {
    for (const step of steps.filter(s => done.includes(s.name)).reverse()) {
      await retryForever(() => step.undo!(orderId))
      await log.undone(orderId, step.name)
    }
  }
}`
export const PY = `
def run_saga(order_id, steps, log):
    done = log.finished_steps(order_id)
    try:
        for step in steps:
            if step.name in done:
                continue
            retry(lambda: step.run(order_id))      # must be safe to repeat
            log.finished(order_id, step.name)
            done.append(step.name)
    except Refused:
        for step in reversed([s for s in steps if s.name in done]):
            retry_forever(lambda: step.undo(order_id))
            log.undone(order_id, step.name)`
export const SQL = `
-- Payments: a step that is safe to repeat.
-- The unique key turns a second attempt into "nothing to do".
CREATE TABLE charge (
  order_id  uuid PRIMARY KEY,
  amount    numeric NOT NULL,
  refunded  boolean NOT NULL DEFAULT false
);

INSERT INTO charge (order_id, amount)
VALUES ($1, $2)
ON CONFLICT (order_id) DO NOTHING;

-- Undo, also safe to repeat.
UPDATE charge SET refunded = true WHERE order_id = $1;`
