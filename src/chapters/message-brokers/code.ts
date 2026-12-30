export const TS = `
// Checkout writes the order down once and moves on (amqplib).
const conn = await amqp.connect(process.env.BROKER_URL!)
const channel = await conn.createConfirmChannel()

export async function announce(order: Order) {
  channel.publish('orders', 'order.placed', Buffer.from(JSON.stringify(order)), {
    persistent: true,          // written to disk, so a restart doesn't lose it
    messageId: order.id,
  })
  await channel.waitForConfirms()   // the broker has it now
}`
export const PY = `
# A queue. Several mailers can run this at once; each email goes to one of them (pika).
def handle(channel, method, properties, body):
    send_email(json.loads(body))
    channel.basic_ack(method.delivery_tag)      # done, so the broker deletes it

channel.basic_qos(prefetch_count=1)             # take one job at a time
channel.basic_consume("mailer", handle)
channel.start_consuming()
# If this process dies before the ack, the broker gives the message to another mailer.`
export const JAVA = `
// A log. Accounts reads it and saves its place (Apache Kafka).
consumer.subscribe(List.of("orders"));
while (true) {
  for (var order : consumer.poll(Duration.ofSeconds(1))) {
    ledger.record(order.key(), order.value());
  }
  consumer.commitSync();     // our place. Nothing is deleted.
}
// To read Tuesday again, stop the readers and move their place back:
// kafka-consumer-groups.sh --bootstrap-server broker:9092 --group accounts \\
//   --topic orders --reset-offsets --to-datetime 2026-03-03T09:00:00.000 --execute`
