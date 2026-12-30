import type { SCell, Scene } from '../../scene/types.ts'

const strip = (f: (i: number) => 'none' | 'quick' | 'slow'): SCell[] => Array.from({ length: 48 }, (_, i) => { const k = f(i); return k === 'none' ? { tone: 'dim' } : { tone: k === 'slow' ? 'bad' : 'info', solid: true } })
const inStop = (i: number) => i >= 20 && i < 32
// 40 requests a second for 8.6 s, with one stop of 0.6 s: 24 of 344 wait, from 600 ms down to 0.
const curve = Array.from({ length: 101 }, (_, i) => { const slow = 24 / 344, q = i / 100; return [i, q < 1 - slow ? 1 : 1 + ((q - (1 - slow)) / slow) * 600] as [number, number] })
export const scenes: Record<string, Scene> = {
  claim: {
    caption: 'The page and the postbag describe the same library.',
    nodes: [{ id: 'd', kind: 'doc', x: 130, y: 120, name: 'The library’s page', sub: '“ten times faster”', tone: 'ok' }, { id: 'b', kind: 'box', x: 360, y: 230, name: 'New library' }, { id: 'u', kind: 'users', x: 590, y: 120, name: 'Readers', sub: '“the price hangs”', tone: 'bad' }],
    links: [{ from: 'd', to: 'b', dash: true, label: 'tested it' }, { from: 'u', to: 'b', flow: 1, label: 'use it' }],
    bars: [{ id: 'o', x: 130, y: 330, w: 460, title: 'Average time to look up a price', items: [{ name: 'Old library', v: 10, text: '10 ms' }, { name: 'New library', v: 1, text: '1 ms' }] }],
  },
  average: {
    caption: 'Line up all readers from quickest to slowest. For 93 in 100 the new library is superb. The last few pay for it.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 300, title: 'How long each reader waited, ms', xlabel: 'readers, quickest to slowest, %', xmax: 100, ymax: 640, series: [{ name: '', pts: curve, tone: 'bad' }], at: 99 }],
    texts: [{ id: 'm', x: 90, y: 330, t: 'median: 1 ms', size: 'md' }, { id: 'a', x: 90, y: 305, t: 'average: 23 ms', size: 'md' }, { id: 'c', x: 655, y: 100, t: '99th percentile: 515 ms', size: 'md', align: 'end' }],
  },
  waiting: {
    caption: 'Two ways to ask. The test goes quiet when the library does. Readers don’t.',
    grids: [{ id: 'l', x: 48, y: 70, cols: 48, wide: 13, size: 22, title: 'The library: red is the 0.6 seconds it stopped', cells: Array.from({ length: 48 }, (_, i) => (inStop(i) ? { tone: 'bad' as const, solid: true } : { tone: 'ok' as const })) }, { id: 't', x: 48, y: 160, cols: 48, wide: 13, size: 30, title: 'The test sends, waits, sends again', cells: strip(i => (i === 20 ? 'slow' : inStop(i) ? 'none' : 'quick')) }, { id: 'r', x: 48, y: 260, cols: 48, wide: 13, size: 30, title: 'Readers arrive when they like', cells: strip(i => (inStop(i) ? 'slow' : 'quick')) }],
    texts: [{ id: 'k', x: 48, y: 330, t: 'One slow request in the test. A dozen for the readers.', size: 'md' }],
  },
  omission: {
    caption: 'Four requests were due during the stop. The report says one was slow.',
    tables: [{ id: 't', x: 50, y: 70, w: 620, title: 'One connection, a request due every 150 ms, and a stop from 12.00 to 12.60', cols: ['Due', 'Sent', 'Answered', 'The test wrote', 'A reader waited'], rows: [['12.000', '12.000', '12.601', '601 ms', '601 ms'], ['12.150', '12.601', '12.602', '1 ms', '452 ms'], ['12.300', '12.602', '12.603', '1 ms', '303 ms'], ['12.450', '12.603', '12.604', '1 ms', '154 ms'], ['12.600', '12.604', '12.605', '1 ms', '5 ms']], marks: { '1,3': 'warn', '2,3': 'warn', '3,3': 'warn', '1,4': 'bad', '2,4': 'bad', '3,4': 'bad', '0,3': 'bad', '0,4': 'bad' } }],
    lanes: [{ id: 'l', x: 90, y: 240, w: 540, h: 200, span: 620, actors: ['Test', 'Library'], msgs: [{ from: 0, to: 1, t0: 0, t1: 8, label: 'due 12.000' }, { from: 1, to: 0, t0: 592, t1: 605, label: 'answered 12.601', tone: 'bad' }], bars: [{ actor: 0, t0: 12, t1: 590, tone: 'warn', label: 'three more fall due here, unsent' }, { actor: 1, t0: 12, t1: 590, tone: 'bad', label: 'stopped' }] }],
  },
  clock: {
    caption: 'Same connections, same burst. The clock starts at the timetable, so the waiting is counted.',
    lanes: [{ id: 'l', x: 60, y: 30, w: 600, h: 330, span: 100, actors: ['Timetable', 'Connection', 'Library'], msgs: [{ from: 0, to: 1, t0: 8, t1: 12, label: 'request 2 is due', tone: 'info' }, { from: 1, to: 2, t0: 70, t1: 76, label: 'sent' }, { from: 2, to: 1, t0: 84, t1: 90, label: 'answered', tone: 'ok' }], bars: [{ actor: 1, t0: 12, t1: 70, tone: 'warn', label: 'waiting for a free connection' }, { actor: 0, t0: 8, t1: 90, tone: 'info', label: 'the honest clock' }] }],
    bars: [{ id: 'b', x: 60, y: 385, w: 600, items: [{ name: 'Clock from sending', v: 1, text: '1 ms', tone: 'warn' }, { name: 'Clock from the due time', v: 452, text: '452 ms', tone: 'ok' }] }],
  },
  others: {
    caption: 'None of these is a wrong measurement. Each is the right answer to a question nobody meant to ask.',
    tables: [{ id: 't', x: 40, y: 60, w: 640, title: 'What was tested, and what was learnt', cols: ['The test', 'What it really measured'], rows: [['One book, 100,000 times', 'a cache holding one book'], ['Requests evenly spaced', 'a shop where readers queue politely'], ['Three seconds', 'the seconds between two stops'], ['The first run of the day', 'an empty cache'], ['200 books in the table', 'a scan of 200 rows'], ['Tester and library on one laptop', 'two programs fighting for a processor'], ['The average of four servers’ p99', 'nothing at all']] }],
  },
  decision: {
    caption: 'Measured honestly, at the shop’s 40 a second. The slower library is the better one, for now.',
    bars: [{ id: 'a', x: 60, y: 80, w: 600, title: 'Median', max: 600, items: [{ name: 'Old library', v: 13, text: '13 ms' }, { name: 'New library', v: 1, text: '1 ms', tone: 'ok' }] }, { id: 'b', x: 60, y: 200, w: 600, title: '1 reader in 100 waits longer than', max: 600, items: [{ name: 'Old library', v: 40, text: 'about 40 ms', tone: 'ok' }, { name: 'New library', v: 520, text: 'about 520 ms', tone: 'bad' }] }],
    texts: [{ id: 't', x: 60, y: 300, t: 'Look again before 60 readers a second. The old one can’t pass 100.', size: 'md' }],
  },
}
