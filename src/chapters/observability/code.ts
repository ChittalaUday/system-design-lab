export const TS = `
import { trace, SpanStatusCode } from '@opentelemetry/api'

const tracer = trace.getTracer('checkout')

export const placeOrder = (order: Order) =>
  tracer.startActiveSpan('place order', async span => {
    span.setAttributes({
      'order.id': order.id,
      'order.books': order.books.length,        // exact values are fine here
      'order.payment': order.payment,
    })
    try {
      await reserveStock(order)                 // calls inside join this trace
      await charge(order)
      await sendToWarehouse(order)
      placed.add(1, { payment: order.payment }) // a metric: few labels, few values
      log.info({ orderId: order.id, traceId: span.spanContext().traceId }, 'order placed')
    } catch (e) {
      span.recordException(e as Error)
      span.setStatus({ code: SpanStatusCode.ERROR })
      throw e
    } finally {
      span.end()
    }
  })`
export const SQL = `
-- Run every minute. Orders placed 1 to 60 minutes ago that never arrived.
-- It doesn't matter which service lost them, or whether it noticed.
SELECT o.id, o.trace_id, o.payment, o.server, o.release
FROM orders AS o
LEFT JOIN warehouse_receipts AS w ON w.order_id = o.id
WHERE o.placed_at BETWEEN now() - interval '60 minutes'
                      AND now() - interval '1 minute'
  AND w.order_id IS NULL;`
export const YAML = `
# OpenTelemetry Collector: hold each trace for 90 seconds, then decide.
processors:
  tail_sampling:
    decision_wait: 90s
    num_traces: 500000
    policies:
      - name: errors
        type: status_code
        status_code: { status_codes: [ERROR] }
      - name: slow
        type: latency
        latency: { threshold_ms: 2000 }
      - name: lost            # the check in SQL adds a span marked "lost"
        type: string_attribute
        string_attribute: { key: order.outcome, values: [lost] }
      - name: a-few-others
        type: probabilistic
        probabilistic: { sampling_percentage: 1 }`
