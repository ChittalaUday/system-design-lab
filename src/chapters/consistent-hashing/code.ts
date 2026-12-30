export const TS = `
import { createHash } from 'node:crypto'
const point = (s: string) => createHash('md5').update(s).digest().readUInt32BE(0)

export class Ring {
  private points: { at: number; node: string }[] = []
  constructor(nodes: string[], private perNode = 200) { nodes.forEach(n => this.add(n)) }

  add(node: string) {
    for (let i = 0; i < this.perNode; i++) this.points.push({ at: point(node + '#' + i), node })
    this.points.sort((a, b) => a.at - b.at)
  }
  remove(node: string) { this.points = this.points.filter(p => p.node !== node) }

  get(key: string) {
    const h = point(key)
    let lo = 0, hi = this.points.length          // first point at or after h
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.points[m].at < h) lo = m + 1; else hi = m }
    return this.points[lo % this.points.length].node   // past the end? wrap round
  }
}`
export const PY = `
import bisect, hashlib

def point(s):
    # Not the built-in hash(): Python gives strings a different one in every process.
    return int.from_bytes(hashlib.md5(s.encode()).digest()[:4], "big")

class Ring:
    def __init__(self, nodes, per_node=200):
        self.points = sorted((point(f"{n}#{i}"), n) for n in nodes for i in range(per_node))

    def remove(self, node):
        self.points = [p for p in self.points if p[1] != node]

    def get(self, key):
        i = bisect.bisect_left(self.points, (point(key), ""))
        return self.points[i % len(self.points)][1]    # wrap round`
export const GO = `
type point struct { at uint32; node string }
type Ring struct { points []point }

func at(s string) uint32 {
	sum := md5.Sum([]byte(s))
	return binary.BigEndian.Uint32(sum[:4])
}

func New(nodes []string, perNode int) *Ring {
	r := &Ring{}
	for _, n := range nodes {
		for i := 0; i < perNode; i++ {
			r.points = append(r.points, point{at(fmt.Sprintf("%s#%d", n, i)), n})
		}
	}
	sort.Slice(r.points, func(i, j int) bool { return r.points[i].at < r.points[j].at })
	return r
}

func (r *Ring) Get(key string) string {
	h := at(key)
	i := sort.Search(len(r.points), func(i int) bool { return r.points[i].at >= h })
	return r.points[i%len(r.points)].node // wrap round
}`
