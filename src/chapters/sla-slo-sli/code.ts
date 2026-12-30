export const YAML = `
# Prometheus rules. Target 99.9%, so 0.001 of pages may be bad.
groups:
  - name: shop-pages
    rules:
      - record: pages:bad:5m
        expr: 1 - sum(rate(pages_good_total[5m])) / sum(rate(pages_total[5m]))
      - record: pages:bad:1h
        expr: 1 - sum(rate(pages_good_total[1h])) / sum(rate(pages_total[1h]))
      - record: pages:bad:2h
        expr: 1 - sum(rate(pages_good_total[2h])) / sum(rate(pages_total[2h]))
      - record: pages:bad:1d
        expr: 1 - sum(rate(pages_good_total[1d])) / sum(rate(pages_total[1d]))

      - alert: BudgetBurningFast          # rings the phone
        expr: pages:bad:1h > 14 * 0.001 and pages:bad:5m > 14 * 0.001
        labels: { severity: page }
      - alert: BudgetBurningSlowly        # leaves a note
        expr: pages:bad:1d > 2 * 0.001 and pages:bad:2h > 2 * 0.001
        labels: { severity: ticket }`
export const SQL = `
-- PostgreSQL. The SLI and the budget, from the load balancer's log.
SELECT count(*) FILTER (WHERE status < 500 AND took_ms < 1000)
         / count(*)::numeric                              AS good_share,
       1 - count(*) FILTER (WHERE status >= 500 OR took_ms >= 1000)
         / (0.001 * count(*))                             AS budget_left
FROM requests
WHERE at > now() - interval '30 days'
  AND path NOT LIKE '/health%';           -- our own checks aren't readers`
export const TS = `
type Count = { bad: number; all: number }
const TARGET = 0.999

/** 1 spends the budget in exactly 30 days. 10 spends it in 3. */
export const burnRate = ({ bad, all }: Count) =>
  all ? bad / all / (1 - TARGET) : 0

/** Loud enough over the long window, and still going on in the short one. */
export const ringing = (line: number, long: Count, short: Count) =>
  burnRate(long) > line && burnRate(short) > line

export const hoursLeft = (budgetLeft: number, burn: number) =>
  (budgetLeft * 30 * 24) / burn           // budgetLeft: 1 is all of it`
