export const PY = `
import socket

# TCP: a connection. Bytes arrive complete and in order.
with socket.create_connection(("shop.inkwell.example", 9000), timeout=5) as s:
    s.settimeout(5)
    s.sendall(b"order 1041: The Salt Orchard x2\\n")
    reply = s.makefile("rb").readline()
    # An ACK only means the other machine has the bytes.
    # This reply means the shop has the order.
    assert reply == b"saved 1041\\n"

# UDP: separate packets, addressed one by one. No answer is expected.
voice = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
previous = b""
for number, sound in enumerate(microphone()):          # 20 ms each
    packet = number.to_bytes(4) + len(sound).to_bytes(2) + sound + previous
    voice.sendto(packet, ("shop.inkwell.example", 9001))
    previous = sound                                   # the spare copy`
export const TS = `
import net from 'node:net'
import dgram from 'node:dgram'

// TCP: you get a stream of bytes, not messages. Mark where each order ends.
export const orders = net.createServer(socket => {
  let text = ''
  socket.setEncoding('utf8').on('data', chunk => {
    text += chunk
    const lines = text.split('\\n')
    text = lines.pop()!                     // the last piece may be half an order
    for (const line of lines) socket.write(\`saved \${save(line)}\\n\`)
  })
})

// UDP: whole packets, perhaps missing, repeated or out of order.
export const voice = dgram.createSocket('udp4')
let last = -1
voice.on('message', packet => {
  const number = packet.readUInt32BE(0)
  if (number <= last) return                // too late to play
  const end = 6 + packet.readUInt16BE(4)
  if (number === last + 2) play(number - 1, packet.subarray(end))   // the spare copy
  play(number, packet.subarray(6, end))
  last = number
})`
