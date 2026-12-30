export const TS = `
// The phone. Everything without a tick stays in the outbox, also after a restart.
const outbox = new Map<string, Message>()

function write(chat: string, body: string) {
  const m = { id: crypto.randomUUID(), chat, seq: nextSeq(chat), body }   // made once, never changed
  outbox.set(m.id, m)
  send(m)
}
const send = (m: Message) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m))
}
setInterval(() => outbox.forEach(send), 1000)          // no tick yet? the same ID goes again
const onTick = (id: string) => outbox.delete(id)       // the server has saved it`
export const GO = `
// The chat server. If save fails there is no tick, and the phone sends it again.
func (s *Server) onMessage(ctx context.Context, conn *websocket.Conn, m Message) error {
	fresh, err := s.save(ctx, m) // the SQL in the next tab
	if err != nil {
		return err
	}
	if fresh {
		s.deliver(m) // may fail: the inbox still has it
	}
	return conn.WriteJSON(Tick{ID: m.ID}) // repeats get a tick too
}`
export const SQL = `
-- message_id is unique, so a repeat inserts nothing.
-- Message and inbox are saved together, or not at all.
with saved as (
  insert into messages (message_id, chat_id, sender_id, sender_seq, body)
  values ($1, $2, $3, $4, $5)
  on conflict (message_id) do nothing
  returning message_id, chat_id
)
insert into inbox (reader_id, message_id)
select m.reader_id, s.message_id
from saved s
join chat_members m using (chat_id)
where m.reader_id <> $3;`
