export const TS = `
// Google Cloud Pub/Sub. The price team publishes once and knows no listeners.
const topic = pubsub.topic('price-changed')

await topic.publishMessage({
  json: { sku: 'salt-orchard', from: 14.99, to: 9.99 },
  attributes: { format: 'paperback', change: 'down' },   // filters can read these
})

// The labels team owns this subscription, its queue and its filter.
await topic.createSubscription('shelf-labels', {
  filter: 'attributes.format = "paperback"',
  ackDeadlineSeconds: 30,
  deadLetterPolicy: { deadLetterTopic: deadTopic, maxDeliveryAttempts: 5 },
})`
export const PY = `
# Each team pulls from its own subscription, at its own pace.
def on_change(message):
    change = json.loads(message.data)
    if labels.price_of(change["sku"]) != change["to"]:   # safe if it arrives twice
        labels.reprint(change)
    message.ack()

flow = pubsub_v1.types.FlowControl(max_messages=20)      # no more than 20 at once
future = subscriber.subscribe(subscription, callback=on_change, flow_control=flow)
future.result()`
export const TF = `
# The same idea on AWS: a topic, a queue per team, a filter per team.
resource "aws_sns_topic_subscription" "shelf_labels" {
  topic_arn     = aws_sns_topic.price_changed.arn
  protocol      = "sqs"
  endpoint      = aws_sqs_queue.shelf_labels.arn
  filter_policy = jsonencode({ format = ["paperback"] })
}`
