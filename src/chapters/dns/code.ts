export const ZONE = `
; Inkwell's zone. The number after each name is its TTL, in seconds.
$ORIGIN inkwell.example.
@        86400  IN  NS     ns1.hosting-a.example.
@        86400  IN  NS     ns1.hosting-b.example.   ; another company
shop     14400  IN  A      198.51.100.7             ; 4 hours on ordinary days
shop     14400  IN  AAAA   2001:db8::7
www      14400  IN  CNAME  shop
@        14400  IN  MX     10 mail.hosting-a.example.`
export const SH = `
# What does my own resolver say, and for how much longer?
dig +noall +answer shop.inkwell.example
#   shop.inkwell.example.  1874  IN  A  198.51.100.7
#                          ^ seconds left on this resolver's copy

# What does Inkwell's own name server say right now?
dig +short @ns1.hosting-a.example shop.inkwell.example

# Walk down from the root, one step at a time.
dig +trace shop.inkwell.example

# The other direction: which name goes with this address?
dig +short -x 198.51.100.7`
export const TS = `
import { Resolver } from 'node:dns/promises'

const PUBLIC = ['1.1.1.1', '8.8.8.8', '9.9.9.9']

// Run this after a move. Switch the old server off when nobody is left,
// and its own logs agree.
export async function stillOld(name: string, oldAddress: string) {
  const answers = await Promise.all(PUBLIC.map(async server => {
    const resolver = new Resolver({ timeout: 3000 })
    resolver.setServers([server])
    return { server, records: await resolver.resolve4(name, { ttl: true }) }
  }))
  return answers
    .flatMap(a => a.records.map(r => ({ server: a.server, ...r })))
    .filter(r => r.address === oldAddress)    // { server, address, ttl }
}`
