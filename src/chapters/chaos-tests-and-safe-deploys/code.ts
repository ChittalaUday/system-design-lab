export const YAML = `
# Argo Rollouts on Kubernetes
apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata: { name: checkout }
spec:
  replicas: 48
  # selector and template as in a normal Deployment
  strategy:
    canary:
      analysis:                       # runs beside the steps; failing it rolls back
        templates: [{ templateName: extra-failures }]
        startingStep: 1
      steps:
        - setWeight: 6                # about 3 servers
        - pause: { duration: 11m }
        - setWeight: 50
        - pause: { duration: 5m }     # the rest follows
---
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata: { name: extra-failures }
spec:
  metrics:
    - name: extra-failures
      interval: 1m
      failureLimit: 1
      successCondition: result[0] < 0.009
      provider:
        prometheus:
          address: http://prometheus:9090
          query: checkout:failure_ratio:canary - checkout:failure_ratio:stable`
export const TS = `
interface Seen { orders: number; failed: number }

/** Compare the two versions over the same minutes. */
export function judge(fresh: Seen, stable: Seen, limit = 0.009): 'wait' | 'go back' | 'fine' {
  if (fresh.orders < 200 || stable.orders < 200) return 'wait'   // too few to say
  const worse = fresh.failed / fresh.orders - stable.failed / stable.orders
  return worse > limit ? 'go back' : 'fine'
}

judge({ orders: 380, failed: 38 }, { orders: 5600, failed: 11 }) // 'go back'
judge({ orders: 90, failed: 9 }, { orders: 1400, failed: 3 })    // 'wait'`
export const SQL = `
-- Release 42: add the new column. The program writes both, reads the old one.
ALTER TABLE orders ADD COLUMN postcode text;

-- Then copy the old rows, a few thousand at a time, until none are left.
UPDATE orders SET postcode = post_code
WHERE id IN (SELECT id FROM orders
             WHERE postcode IS NULL AND post_code IS NOT NULL LIMIT 5000);

-- Release 43 reads the new column. Release 44 stops writing the old one.
-- Release 45, weeks later. This step can’t be undone:
ALTER TABLE orders DROP COLUMN post_code;`
