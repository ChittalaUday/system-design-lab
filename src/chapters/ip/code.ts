export const PY = `
import ipaddress as ip

block = ip.ip_network("10.0.0.0/22")
sites = {
    "shop": ip.ip_network("10.0.0.0/25"),
    "office": ip.ip_network("10.0.1.0/26"),
    "warehouse": ip.ip_network("10.0.1.128/27"),
}

for a in sites:
    assert sites[a].subnet_of(block)
    for b in sites:
        assert a == b or not sites[a].overlaps(sites[b]), f"{a} overlaps {b}"

print(sites["office"].num_addresses - 2)             # 62
print(sites["office"].supernet())                    # 10.0.1.0/25, once doubled
print(ip.ip_address("10.0.1.7") in sites["office"])  # True`
export const TS = `
// An IPv4 address is a 32-bit number. A prefix says how many bits must match.
const toInt = (a: string) => a.split('.').reduce((n, part) => n * 256 + Number(part), 0)

function contains(range: string, address: string): boolean {
  const [start, prefix] = range.split('/')
  const size = 2 ** (32 - Number(prefix))
  return Math.floor(toInt(address) / size) === Math.floor(toInt(start) / size)
}

contains('10.0.1.0/26', '10.0.1.7')    // true
contains('10.0.1.0/26', '10.0.1.70')   // false`
export const GO = `
// Longest prefix wins, as in a router.
func route(table []netip.Prefix, to netip.Addr) (best netip.Prefix, ok bool) {
	for _, p := range table {
		if p.Contains(to) && (!ok || p.Bits() > best.Bits()) {
			best, ok = p, true
		}
	}
	return best, ok
}`
