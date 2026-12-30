export const PY = `
# Amazon SQS with boto3. The queue's redrive policy sets messages aside after 3 tries.
while True:
    reply = sqs.receive_message(QueueUrl=URL, MaxNumberOfMessages=1,
                                WaitTimeSeconds=20, VisibilityTimeout=5)
    for message in reply.get("Messages", []):
        order = json.loads(message["Body"])
        if not labels.already_printed(order["id"]):    # it may be a second delivery
            labels.print(order)
        sqs.delete_message(QueueUrl=URL, ReceiptHandle=message["ReceiptHandle"])
# If print() raises, nothing is deleted, and the message comes back after 5 seconds.`
export const TF = `
resource "aws_sqs_queue" "labels" {
  name                       = "labels"
  visibility_timeout_seconds = 5
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.labels_dead.arn
    maxReceiveCount     = 3
  })
}

resource "aws_sqs_queue" "labels_dead" {
  name                      = "labels-dead"
  message_retention_seconds = 1209600   # 14 days, the longest allowed
}`
export const GO = `
// Backpressure inside one program: a channel with room for 160 orders.
var orders = make(chan Order, 160)

func accept(w http.ResponseWriter, o Order) {
	select {
	case orders <- o:
		w.WriteHeader(http.StatusAccepted)
	default: // full: say so now, while the caller can still choose
		w.Header().Set("Retry-After", "10")
		http.Error(w, "busy, please try again", http.StatusServiceUnavailable)
	}
}`
