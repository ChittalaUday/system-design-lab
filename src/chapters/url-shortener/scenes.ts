import type { Scene } from '../../scene/types.ts'
import { num } from '../../lab/kit.ts'

// Ten years of links, from the estimate in the lesson: 40 a second on average.
const LINKS = 40 * 31.5e6 * 10
/** Keys taken, and links overwritten, when each key is the first n characters of a hash and nobody checks. */
const hashed = (n: number) => { const K = 62 ** n, taken = K * (1 - Math.exp(-LINKS / K)); return { K, share: taken / K, lost: LINKS - taken } }
const big = (n: number) => (n >= 1e12 ? `${num(n / 1e12, 1)} trillion` : n >= 1e9 ? `${num(n / 1e9, n < 1e10 ? 1 : 0)} billion` : `${num(n / 1e6)} million`)
export const scenes: Record<string, Scene> = {
  wrong: {
    caption: 'Two books, one key. The second book took the place of the first, and 4,000 bookmarks are already in readers’ books.',
    nodes: [
      { id: 'm', kind: 'book', x: 90, y: 90, name: '4,000 bookmarks', sub: 'inkw.ll/Yp3k' }, { id: 'k', kind: 'key', x: 360, y: 200, name: 'Yp3k', tone: 'bad' },
      { id: 'a', kind: 'doc', x: 620, y: 90, name: '“A Field Guide to Fog”', sub: 'made in March', tone: 'dim' }, { id: 'b', kind: 'doc', x: 620, y: 330, name: '“Nine Small Rivers”', sub: 'made in June', tone: 'bad' },
    ],
    links: [{ from: 'm', to: 'k', flow: 1 }, { from: 'k', to: 'a', dash: true, cut: true }, { from: 'k', to: 'b', tone: 'bad', flow: 1, arrow: true }],
  },
  api: {
    caption: 'A publisher makes and deletes links and has to prove who it is. A reader only needs the short address.',
    lanes: [{ id: 'l', x: 50, y: 20, w: 620, h: 420, span: 10, actors: ['Publisher', 'inkw.ll', 'Reader'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 0.9, label: 'POST /links + API key' }, { from: 1, to: 0, t0: 1.5, t1: 2.1, label: '201, use k7Qp2xB', tone: 'ok' },
      { from: 2, to: 1, t0: 3.2, t1: 3.8, label: 'GET /k7Qp2xB' }, { from: 1, to: 2, t0: 4.4, t1: 5, label: '302, go to the book', tone: 'ok' },
      { from: 0, to: 1, t0: 6, t1: 6.6, label: 'DELETE /links/k7Qp2xB' }, { from: 1, to: 0, t0: 7.1, t1: 7.7, label: '204, done', tone: 'ok' },
      { from: 2, to: 1, t0: 8.2, t1: 8.8, label: 'GET /k7Qp2xB' }, { from: 1, to: 2, t0: 9.2, t1: 9.8, label: '410, gone', tone: 'warn' }] }],
  },
  estimate: {
    caption: 'Six short sums. The disks are the surprise: a link is tiny, and ten years of them fill seven machines.',
    tables: [{ id: 'e', x: 40, y: 60, w: 640, title: 'inkw.ll on paper', cols: ['What', 'Sum', 'Result'], marks: { '3': 'info' }, rows: [
      ['New links', '40 a second on average, 3 times that at peak', '120/s'], ['Clicks', '100 for each new link', '12,000/s'], ['Traffic out', '12,000 answers of 500 bytes', '6 MB/s'],
      ['Disk', '1.26 billion links a year × 10 × 500 bytes', '6.3 TB'], ['Cache', '32 million popular links × 500 bytes', '16 GB'], ['Keys', '12.6 billion, never reused', '7 characters']] }],
    texts: [{ id: 'n', x: 40, y: 270, t: 'A year is about 31.5 million seconds.' }],
  },
  keys: {
    caption: 'Each square is a hundredth of all keys of that length, after ten years. A new hash that lands on a filled square replaces a link.',
    grids: [5, 6, 7].map((n, i) => { const { K, share } = hashed(n); return { id: 'g' + n, x: 40 + i * 230, y: 90, cols: 10, size: 18, title: `${n} characters: ${big(K)}`, cells: Array.from({ length: 100 }, (_, j) => ({ tone: j < Math.round(share * 100) ? 'bad' as const : 'plain' as const, solid: j < Math.round(share * 100) })) } }),
    texts: [5, 6, 7].flatMap((n, i) => { const { share, lost } = hashed(n); return [{ id: 's' + n, x: 40 + i * 230, y: 300, size: 'md' as const, t: share < 0.01 ? `${num(share * 100, 1)}% taken` : `${num(share * 100)}% taken` }, { id: 'o' + n, x: 40 + i * 230, y: 322, t: `${big(lost)} overwritten`, tone: 'bad' as const }] }),
  },
  guess: {
    caption: 'Whoever holds one key of a counter can walk to the next. Random keys have no next.',
    tables: [
      { id: 'c', x: 40, y: 60, w: 300, title: 'Counting up', cols: ['Key', 'Opens'], marks: { '1': 'info', '2': 'bad', '3': 'bad' }, rows: [['1NQ8Wp', 'A Field Guide to Fog'], ['1NQ8Wq', 'the link on your bookmark'], ['1NQ8Wr', 'a private wish list'], ['1NQ8Ws', 'an unpublished cover']] },
      { id: 'p', x: 380, y: 60, w: 300, title: 'From the key service', cols: ['Key', 'Opens'], marks: { '1': 'info' }, rows: [['k7Qp2xA', 'nothing'], ['k7Qp2xB', 'the link on your bookmark'], ['k7Qp2xC', 'nothing'], ['k7Qp2xD', 'nothing']] },
    ],
    nodes: [{ id: 's', kind: 'key', x: 200, y: 300, name: 'Key service', sub: '3.5 trillion, shuffled', tone: 'info' }, { id: 'a', kind: 'server', x: 530, y: 260, name: 'Server 1' }, { id: 'b', kind: 'server', x: 530, y: 390, name: 'Server 2' }],
    links: [{ from: 's', to: 'a', arrow: true, label: '1,000 unused keys' }, { from: 's', to: 'b', arrow: true, label: '1,000 others' }],
  },
  store: {
    caption: 'A hash of the key picks the shard. Any server can work it out, so a click asks one machine and no other.',
    tables: [{ id: 't', x: 60, y: 50, w: 600, title: 'links', cols: ['Key', 'Address', 'Delete after', 'Shard'], marks: { '1': 'info' }, rows: [['k7Qp2xB', 'inkwell.example/books/field-guide-to-fog', '2036-03-01', 3], ['fog', 'inkwell.example/books/field-guide-to-fog', '2036-03-01', 5], ['Zt09LmQ', 'inkwell.example/signings/leeds', '2036-06-14', 1], ['a81RwXe', 'press.example/nine-small-rivers', '2036-06-20', 7]] }],
    nodes: Array.from({ length: 7 }, (_, i) => ({ id: 'd' + i, kind: 'db' as const, x: 78 + i * 94, y: 270, name: `Shard ${i + 1}`, sub: '0.9 of 1 TB', fill: 0.9, tone: i === 4 ? 'info' as const : 'plain' as const })),
  },
  codes: {
    caption: 'After a 301 the browser may never ask again. After a 302 every click comes past you.',
    lanes: [{ id: 'l', x: 50, y: 20, w: 620, h: 420, span: 10, actors: ['Browser', 'inkw.ll', 'Browser 2'], msgs: [
      { from: 0, to: 1, t0: 0.6, t1: 1.3, label: 'first click' }, { from: 1, to: 0, t0: 1.9, t1: 2.6, label: '301, moved for good', tone: 'warn' },
      { from: 2, to: 1, t0: 3.2, t1: 3.9, label: 'first click' }, { from: 1, to: 2, t0: 4.5, t1: 5.2, label: '302, there for now', tone: 'ok' },
      { from: 2, to: 1, t0: 6.8, t1: 7.5, label: 'second click' }, { from: 1, to: 2, t0: 8.1, t1: 8.8, label: '302, there for now', tone: 'ok' }],
      bars: [{ actor: 0, t0: 2.6, t1: 9.6, tone: 'warn', label: 'goes straight there' }] }],
  },
  viral: {
    caption: 'The cache is split by key, so one link has one server. Its neighbours are idle, and more of them wouldn’t help.',
    nodes: [
      { id: 'u', kind: 'users', x: 65, y: 220, name: 'Readers' }, { id: 's', kind: 'server', x: 250, y: 220, name: '24 redirect servers' },
      { id: 'a', kind: 'cache', x: 460, y: 70, name: 'Cache 1', sub: '4% busy', tone: 'ok' }, { id: 'b', kind: 'cache', x: 460, y: 220, name: 'Cache 2', sub: 'full at 40,000/s', tone: 'bad', fill: 1 }, { id: 'c', kind: 'cache', x: 460, y: 370, name: 'Cache 3', sub: '4% busy', tone: 'ok' },
      { id: 'd', kind: 'db', x: 655, y: 220, name: 'Its shard', sub: 'full at 1,000/s', tone: 'bad', fill: 1 },
    ],
    links: [{ from: 'u', to: 's', flow: 3, label: '102,000/s' }, { from: 's', to: 'a', flow: 0.3 }, { from: 's', to: 'b', flow: 3, tone: 'bad', label: '90,000/s' }, { from: 's', to: 'c', flow: 0.3 }, { from: 'b', to: 'd', flow: 3, tone: 'bad', label: 'the rest' }],
  },
}
