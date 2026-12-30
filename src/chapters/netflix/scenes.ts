import type { SCell, Scene } from '../../scene/types.ts'

// A train journey: the speed of the line each minute, and the largest version that fits in 80% of it.
const LINE = [3.4, 3.8, 3.1, 2.6, 1.5, 0.9, 0.6, 0.4, 0.4, 0.7, 1.4, 2.5, 3.6, 4.6, 4.8, 4.4, 2.8, 1.6, 1.3, 2.2, 3.2], STEPS = [3.5, 1.9, 1, 0.5, 0.3]
const steps = (v: number[]) => v.flatMap((y, i) => (i ? [[i, v[i - 1]], [i, y]] : [[0, y]]) as [number, number][])
const piece = (r: number, c: number): SCell => { const n = r * 9 + c; return r === 4 ? { tone: 'ok', solid: true } : n > 26 ? { tone: 'ok', solid: true } : n > 20 ? { t: '...', tone: 'info' } : { tone: 'dim' } }

export const scenes: Record<string, Scene> = {
  one: {
    caption: 'One large file in Leeds. It fits the office line, and hardly anybody else’s.',
    nodes: [{ id: 'f', kind: 'disk', x: 100, y: 220, name: 'One film, one file', sub: 'needs 6 Mbit/s' }, { id: 'o', kind: 'laptop', x: 580, y: 80, name: 'The office', sub: 'plays', tone: 'ok' }, { id: 't', kind: 'phone', x: 580, y: 220, name: 'On a train', sub: '1 Mbit/s, stops', tone: 'bad' }, { id: 's', kind: 'laptop', x: 580, y: 360, name: 'Singapore', sub: 'stops every minute', tone: 'bad' }],
    links: [{ from: 'f', to: 'o', flow: 2, tone: 'ok', label: '100 Mbit/s' }, { from: 'f', to: 't', flow: 0.2, tone: 'bad', label: 'weak signal' }, { from: 'f', to: 's', flow: 0.4, tone: 'bad', label: '11,000 km' }],
  },
  needs: {
    caption: 'Nothing here has to be instant except playing. Uploading and encoding may take hours.',
    tables: [
      { id: 'f', x: 30, y: 60, w: 310, title: 'Readers and publishers can', cols: ['Need', 'Detail'], rows: [['Upload', 'a film or audiobook'], ['Play', 'on any line, and resume'], ['Search', 'title, author, reader'], ['Comment', 'and share a link'], ['Later', 'downloads for flights']], marks: { '1': 'info' } },
      { id: 'n', x: 380, y: 60, w: 310, title: 'How well', cols: ['Quality', 'Target'], rows: [['Start', 'within 2 seconds'], ['Stops', 'under 1 in 100 plays'], ['Rights', 'only where allowed'], ['A new film', 'ready in 18 hours'], ['The bill', 'set before the premiere']], marks: { '0': 'info', '1': 'info' } },
      { id: 'c', x: 30, y: 280, w: 660, title: 'The calls', cols: ['Call', 'What it does'], rows: [['POST /uploads', 'get addresses for the parts, then send them straight to storage'], ['POST /films/fog/play', 'check the rights, answer with a playlist address'], ['GET /search?q=orchard', 'films and audiobooks that match'], ['POST /films/fog/comments', 'add a comment, at a minute in the film if you like']] }],
  },
  sums: {
    caption: 'An average day needs 27 Gbit/s. A premiere needs ten times that, for two hours.',
    tables: [{ id: 't', x: 40, y: 45, w: 640, title: 'What’s stored and what’s sent', cols: ['What', 'Sum', 'Result'], rows: [['One film, 5 versions', '7.2 Mbit/s × 5,400 s ÷ 8', '4.8 GB'], ['2,000 films', '2,000 × 4.8 GB', '9.7 TB'], ['50,000 audiobooks', '10 hours each at 64 kbit/s', '14 TB'], ['Listening', '800,000 hours × 29 MB', '23 TB a day'], ['Watching', '200,000 hours × 1.35 GB', '270 TB a day'], ['On average', '293 TB × 8 ÷ 86,400 s', '27 Gbit/s'], ['Premiere', '75,000 people × 3.5 Mbit/s', '260 Gbit/s']], marks: { '5': 'info', '6': 'warn' } }],
    bars: [{ id: 'b', x: 40, y: 305, w: 640, title: 'Sending, in Gbit/s', items: [{ name: 'Average day', v: 27 }, { name: 'Premiere', v: 260, tone: 'warn' }, { name: 'What Leeds can send', v: 40, tone: 'bad' }] }],
  },
  pieces: {
    caption: 'Forty-five small jobs from one long film. Any machine can take any piece, and a lost piece costs minutes.',
    nodes: [{ id: 'o', kind: 'disk', x: 70, y: 110, name: 'The original', sub: '100 GB' }, { id: 'q', kind: 'queue', x: 225, y: 110, name: 'Jobs', stack: 4 }, { id: 'm', kind: 'server', x: 390, y: 110, name: '40 encoders', fill: 1, tone: 'info' }, { id: 'e', kind: 'disk', x: 620, y: 110, name: 'Finished pieces', sub: 'then a playlist', tone: 'ok' }],
    links: [{ from: 'o', to: 'q', flow: 1, label: 'cut' }, { from: 'q', to: 'm', flow: 1.4 }, { from: 'm', to: 'e', flow: 1.4, tone: 'ok', label: 'check, store' }],
    grids: [{ id: 'g', x: 150, y: 235, cols: 9, wide: 58, size: 34, title: 'Nine pieces of ten minutes, in five versions', cells: Array.from({ length: 45 }, (_, i) => piece(Math.floor(i / 9), i % 9)) }],
    texts: STEPS.map((s, i) => ({ id: 's' + i, x: 140, y: 257 + i * 34, t: `${s} Mbit/s`, align: 'end' as const })),
  },
  adapt: {
    caption: 'The player checks the line after every few seconds of film and picks the next piece to fit.',
    plots: [{ id: 'p', x: 80, y: 60, w: 590, h: 300, title: 'Twenty minutes on the train', xlabel: 'minutes', ylabel: 'Mbit/s', series: [{ name: 'the line', pts: LINE.map((y, i) => [i, y] as [number, number]), tone: 'plain', dash: true }, { name: 'version played', pts: steps(LINE.map(l => STEPS.find(s => s <= l * 0.8) ?? 0.3)), tone: 'info' }], xmax: 20, ymax: 5 }],
    texts: [{ id: 'a', x: 301, y: 142, t: 'Tunnel: a soft picture,\nand no stop', align: 'middle', size: 'md' }],
  },
  edge: {
    h: 480,
    caption: 'The shop decides who may watch and where from. The film itself never passes through the shop.',
    zones: [{ id: 'z', x: 385, y: 20, w: 320, h: 205, name: 'Britain' }, { id: 'y', x: 385, y: 250, w: 320, h: 205, name: 'Singapore' }],
    nodes: [{ id: 'w', kind: 'shop', x: 90, y: 80, name: 'The shop', sub: 'rights, addresses' }, { id: 'o', kind: 'disk', x: 90, y: 350, name: 'Leeds store', sub: 'every version, once' }, { id: 'e', kind: 'cache', x: 455, y: 162, name: 'Leeds edge', sub: '250 Gbit/s', tone: 'info' }, { id: 's', kind: 'cache', x: 455, y: 350, name: 'Singapore edge', sub: '80 Gbit/s', tone: 'info' }, { id: 'a', kind: 'phone', x: 635, y: 80, name: 'Reader' }, { id: 'b', kind: 'laptop', x: 635, y: 350, name: 'Reader' }],
    links: [{ from: 'w', to: 'a', dash: true, label: 'watch it here' }, { from: 'o', to: 'e', flow: 0.3, label: 'at night, once' }, { from: 'o', to: 's', flow: 0.3, label: 'at night, once' }, { from: 'e', to: 'a', flow: 2, tone: 'info' }, { from: 's', to: 'b', flow: 2, tone: 'info' }],
  },
  tables: {
    caption: 'The database holds facts about the films. The films themselves are files, found by name.',
    tables: [
      { id: 'f', x: 30, y: 45, w: 310, title: 'titles', cols: ['ID', 'title', 'kind', 'minutes'], rows: [['fog', 'A Field Guide to Fog', 'film', '90'], ['salt', 'The Salt Orchard', 'audio', '612']] },
      { id: 'r', x: 380, y: 45, w: 310, title: 'rights', cols: ['title', 'country', 'from'], rows: [['fog', 'GB', '2026-10-01'], ['fog', 'SG', '2026-10-01']], marks: { '0': 'info', '1': 'info' } },
      { id: 'v', x: 30, y: 170, w: 660, title: 'versions', cols: ['title', 'Mbit/s', 'state', 'playlist'], rows: [['fog', '0.3', 'ready', 'films/fog/v7/0300.m3u8'], ['fog', '3.5', 'encoding, 6 of 9', 'films/fog/v7/3500.m3u8']], marks: { '1,2': 'warn' } },
      { id: 'h', x: 30, y: 295, w: 660, title: 'watching, split across machines by reader', cols: ['reader', 'title', 'stopped at', 'when'], rows: [['40', 'fog', '00:41:10', '2026-10-01 21:14'], ['40', 'salt', '03:07:52', '2026-10-02 08:05']] }],
  },
  whole: {
    h: 480,
    caption: 'Two halves that hardly touch: a small shop that answers questions, and a wide pipe that sends films.',
    nodes: [
      { id: 'p', kind: 'user', x: 70, y: 90, name: 'Publisher' }, { id: 'o', kind: 'disk', x: 230, y: 90, name: 'Store' }, { id: 'e', kind: 'server', x: 390, y: 90, name: 'Encoders' }, { id: 'c', kind: 'cache', x: 620, y: 90, name: 'Edges', sub: '97 in 100 requests', tone: 'info' },
      { id: 'r', kind: 'users', x: 620, y: 270, name: 'Readers' }, { id: 'g', kind: 'lb', x: 390, y: 270, name: 'Gateway', sub: 'country, rights' }, { id: 's', kind: 'server', x: 230, y: 270, name: 'Shop', sub: 'search, comments' }, { id: 'd', kind: 'db', x: 70, y: 270, name: 'Titles' },
      { id: 'q', kind: 'queue', x: 390, y: 410, name: 'What was played', stack: 3 }, { id: 'm', kind: 'server', x: 150, y: 410, name: 'Suggestions', sub: 'and what to copy where' },
    ],
    links: [{ from: 'p', to: 'o', flow: 0.5, label: 'upload' }, { from: 'o', to: 'e', flow: 1 }, { from: 'e', to: 'c', flow: 0.6, label: 'at night' }, { from: 'c', to: 'r', flow: 3, tone: 'info', label: '260 Gbit/s' }, { from: 'r', to: 'g', flow: 0.4 }, { from: 'g', to: 's', flow: 0.4 }, { from: 's', to: 'd', flow: 0.4 }, { from: 'r', to: 'q', dash: true }, { from: 'q', to: 'm', flow: 0.4 }],
  },
}
