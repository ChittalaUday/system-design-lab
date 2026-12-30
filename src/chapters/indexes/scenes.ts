import type { SCell, SGrid, Scene, Tone } from '../../scene/types.ts'

const col = (id: string, x: number, y: number, wide: number, names: string[], tone: Tone = 'plain', hit: string[] = []): SGrid => ({ id, x, y, cols: 1, wide, size: 24, cells: names.map((t): SCell => ({ t, tone: hit.includes(t) ? 'ok' : tone, solid: hit.includes(t) })) })
const row = (id: string, x: number, y: number, wide: number, names: string[], tone: Tone = 'plain'): SGrid => ({ id, x, y, cols: names.length, wide, size: 28, cells: names.map(t => ({ t, tone })) })
const leaves = [['Ash', 'Avery', 'Bell'], ['Bly', 'Byrne', 'Carr'], ['Cole', 'Cope', 'Dale'], ['Dunn', 'Egan', 'Eyre'], ['Fenn', 'Frost', 'Gale'], ['Gray', 'Green', 'Hale'], ['Hart', 'Hope', 'Ivey'], ['Jay', 'Kerr', 'Lane'], ['Lowe', 'Marsh', 'Moss']]
const pairs = [['Bly', 9], ['Bly', 13], ['Cole', 7], ['Cole', 8], ['Cole', 11], ['Cole', 15], ['Dunn', 7], ['Dunn', 9], ['Dunn', 14]] as [string, number][]
const list = (id: string, x: number, title: string, rows: [string, number][], swap = false): SGrid => ({ id, x, y: 80, cols: 2, wide: 120, size: 30, title, cells: rows.flatMap(([a, p]) => { const hit = a === 'Cole' && p < 10, c = { tone: (hit ? 'ok' : 'plain') as Tone, solid: hit }; return swap ? [{ t: `£${p}`, ...c }, { t: a, ...c }] : [{ t: a, ...c }, { t: `£${p}`, ...c }] }) })

export const scenes: Record<string, Scene> = {
  all: {
    caption: 'Each square is a page of the table. Cole’s books are on four of them, and nothing says which.',
    grids: [{ id: 'g', x: 60, y: 70, cols: 20, size: 30, title: 'The books table, read from start to end', cells: Array.from({ length: 200 }, (_, i) => ({ tone: ([37, 82, 121, 176].includes(i) ? 'ok' : 'warn') as Tone, solid: [37, 82, 121, 176].includes(i) })) }],
    texts: [{ id: 't', x: 60, y: 410, t: '40,000 pages at 0.1 ms each: four seconds', size: 'md', tone: 'bad' }],
  },
  copy: {
    caption: 'The table keeps the order the books arrived in. The index is sorted, and each entry says where its row is.',
    tables: [
      { id: 'i', x: 40, y: 90, w: 230, title: 'Index on author', cols: ['Author', 'Page'], rows: [['Bly', 1], ['Cole', 1], ['Cole', 2], ['Cole', 3], ['Dunn', 2], ['Eyre', 2], ['Hale', 1]], marks: { '1': 'ok', '2': 'ok', '3': 'ok' } },
      { id: 'b', x: 330, y: 90, w: 350, title: 'The table', cols: ['Page', 'Title', 'Author', 'Price'], rows: [[1, 'Fog', 'Hale', '£12'], [1, 'Orchard', 'Cole', '£15'], [1, 'Rivers', 'Bly', '£10'], [2, 'Clock', 'Eyre', '£9'], [2, 'Salt', 'Cole', '£7'], [2, 'Harbour', 'Dunn', '£14'], [3, 'Kettle', 'Cole', '£11']], marks: { '1': 'ok', '4': 'ok', '6': 'ok' } },
    ],
  },
  tree: {
    caption: 'Looking for Cole. Three pages are read, out of thirteen. With 200 entries to a page, three levels hold eight million.',
    grids: [
      row('r', 285, 80, 75, ['Dunn', 'Hart'], 'ok'),
      row('m0', 52, 180, 75, ['Bly', 'Cole'], 'ok'), row('m1', 285, 180, 75, ['Fenn', 'Gray']), row('m2', 518, 180, 75, ['Jay', 'Lowe']),
      ...leaves.map((l, i) => col('l' + i, 18 + i * 77, 290, 68, l, i === 2 ? 'info' : 'plain', i === 2 ? ['Cole'] : [])),
    ],
    texts: [{ id: 't1', x: 360, y: 62, align: 'middle', t: 'Before Dunn: go left', tone: 'dim' }, { id: 't2', x: 127, y: 164, align: 'middle', t: 'Cole or later: go right', tone: 'dim' }, { id: 't3', x: 360, y: 400, align: 'middle', t: 'The leaves hold every author in order, with the place of each row.', size: 'md' }],
  },
  split: {
    caption: 'Carr belongs on a page that’s full. The page becomes two, and the page above gets one new entry.',
    grids: [row('p1', 105, 100, 75, ['Dunn', 'Hart']), row('a', 30, 200, 75, ['Ash', 'Bly', 'Cole', 'Cope'], 'warn'), row('p2', 420, 100, 75, ['Cole', 'Dunn', 'Hart'], 'info'), row('b', 370, 200, 68, ['Ash', 'Bly', 'Carr'], 'ok'), row('c', 590, 200, 55, ['Cole', 'Cope'], 'ok')],
    texts: [{ id: 'h1', x: 180, y: 60, align: 'middle', t: 'Before', size: 'md' }, { id: 'h2', x: 532, y: 60, align: 'middle', t: 'After', size: 'md' }, { id: 'n1', x: 180, y: 260, align: 'middle', t: 'Four entries fill a page. Carr makes five.', tone: 'warn' }, { id: 'n2', x: 532, y: 260, align: 'middle', t: 'Three pages written instead of one', tone: 'dim' }],
    bars: [{ id: 'cost', x: 60, y: 330, w: 600, title: 'Pages touched to save one book, at two million books', items: [{ name: 'No index', v: 1, text: '1' }, { name: 'Three indexes', v: 13, text: '13' }, { name: 'Eleven indexes', v: 45, text: '45', tone: 'bad' }] }],
  },
  order: {
    caption: 'Books by Cole under £10 sit side by side in the first list. In the second they’re spread out.',
    grids: [list('ap', 70, 'Author, then price', pairs), list('pa', 410, 'Price, then author', [...pairs].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)), true)],
  },
  sparse: {
    caption: 'One note per block. An order from 14 March can only be in the third block, so the rest are skipped.',
    grids: [
      { id: 'd', x: 40, y: 80, cols: 1, wide: 160, size: 24, title: 'Dense: every row', cells: ['1 Mar', '3 Mar', '4 Mar', '6 Mar', '8 Mar', '11 Mar', '12 Mar', '14 Mar', '17 Mar', '19 Mar', '20 Mar', '23 Mar'].map((t, i) => ({ t, tone: (i === 7 ? 'ok' : 'plain') as Tone, solid: i === 7 })) },
      { id: 's', x: 290, y: 80, cols: 1, wide: 170, size: 72, title: 'Sparse: every block', cells: ['1 to 4 Mar', '6 to 11 Mar', '12 to 17 Mar', '19 to 23 Mar'].map((t, i) => ({ t, tone: (i === 2 ? 'ok' : 'plain') as Tone })) },
      { id: 'o', x: 540, y: 80, cols: 3, wide: 46, size: 72, title: 'Orders, by date', cells: Array.from({ length: 12 }, (_, i) => ({ tone: (i >= 6 && i < 9 ? 'info' : 'dim') as Tone })) },
    ],
  },
  keep: {
    caption: 'Three indexes answer all four questions. The rest were only slowing the sale.',
    tables: [{ id: 't', x: 60, y: 70, w: 600, title: 'What Inkwell keeps', cols: ['Index', 'Questions it answers', 'Verdict'], rows: [['title', 'The book called Rivers', 'keep'], ['price', 'The three cheapest books', 'keep'], ['author, price', 'Books by Cole; those under £10', 'keep'], ['author', 'the line above does it', 'drop'], ['price, author', 'none', 'drop'], ['six “just in case”', 'none', 'drop']], marks: { '0,2': 'ok', '1,2': 'ok', '2,2': 'ok', '3,2': 'bad', '4,2': 'bad', '5,2': 'bad' } }],
    bars: [{ id: 'b', x: 60, y: 310, w: 600, title: 'Disk busy in the sale hour', max: 135, limit: 100, items: [{ name: 'Eleven', v: 135, text: '135%', tone: 'bad' }, { name: 'Three', v: 55, text: '55%', tone: 'ok' }] }],
  },
}
