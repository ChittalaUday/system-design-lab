export const PY = `
from math import ceil

KB, MB, TB = 10**3, 10**6, 10**12          # bytes, counted in thousands
DAY = 86_400                               # seconds

books, pages, page = 2_000_000, 300, 500 * KB
stored = books * pages * page * 3          # three copies of every file
disks = stored / (20 * TB) / 0.8           # a fifth spare

turns = 500_000 * 60 / DAY                 # page turns a second, on average
peak = turns * 4                           # the busy evening
line = peak * page * 8 / 10**9             # bytes to bits, then to Gbit/s
reads = peak / 70 / 0.8                    # disks needed for the reads alone

print(f"{stored / TB:.0f} TB, {ceil(disks)} disks")     # 900 TB, 57 disks
print(f"{peak:.0f} pages/s, {line:.1f} Gbit/s")         # 1389 pages/s, 5.6 Gbit/s
print(f"the reads need {ceil(reads)} disks")              # the reads need 25 disks`
export const TS = `
const MB = 1e6, TB = 1e12, DAY = 86_400

/** Milliseconds to open one page: trips, then the disk, then the bytes. */
function openPage(p: { rttMs: number; trips: number; diskMs: number; bytes: number; lineMbit: number }) {
  const sending = (p.bytes * 8) / (p.lineMbit * 1e6) * 1000
  return p.rttMs * p.trips + p.diskMs + sending
}

openPage({ rttMs: 170, trips: 1, diskMs: 15, bytes: 0.5 * MB, lineMbit: 50 })  // 265
openPage({ rttMs: 10, trips: 1, diskMs: 15, bytes: 0.5 * MB, lineMbit: 50 })   // 105

/** Buy for the largest limit, not for the first one you think of. */
const disks = (bytes: number, readsPerSecond: number) =>
  Math.ceil(Math.max(bytes / (20 * TB), readsPerSecond / 70) / 0.8)

disks(900 * TB, 30e6 / DAY * 4)    // 57, for space
disks(900 * TB, 120e6 / DAY * 4)   // 100, for reads`
export const GO = `
// Constants with units in their names stop most slips before they start.
const (
	KB  = 1_000
	TB  = 1_000 * 1_000 * 1_000 * KB
	KiB = 1 << 10 // 1,024: what memory is counted in
)

// CopyTime says how long moving data takes on a line that is all yours.
func CopyTime(bytes, bitsPerSecond float64) time.Duration {
	return time.Duration(bytes * 8 / bitsPerSecond * float64(time.Second))
}

// CopyTime(3*TB, 1e9) is 6h40m0s`
