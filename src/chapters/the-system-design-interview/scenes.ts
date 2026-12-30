import type { Scene } from '../../scene/types.ts'

// The e-book library: 400,000 visits a day, 30 requests a visit, a peak of ten times the average, 3 queries a request.
const day = 400000 * 30, average = day / 86400, peak = average * 10, queries = peak * 3, n = (v: number) => Math.round(v).toLocaleString('en')
const need = (k: number) => (queries * 1.3 * k) / 1000, times = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]

export const scenes: Record<string, Scene> = {
  drawing: {
    caption: 'It’s a good drawing. The library in it has one desk and 3,000 members.',
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 230, name: 'Readers', sub: '300 visits a day', tone: 'info' }, { id: 'cdn', kind: 'cloud', x: 215, y: 90, name: 'CDN', sub: '200 cities', tone: 'warn' }, { id: 'lb', kind: 'lb', x: 215, y: 230, name: 'Balancer' }, { id: 's', kind: 'server', x: 365, y: 230, name: '12 servers', stack: 3, tone: 'warn' },
      { id: 'c', kind: 'cache', x: 365, y: 90, name: 'Cache', tone: 'warn' }, { id: 'q', kind: 'queue', x: 365, y: 375, name: 'Queue', tone: 'warn' }, { id: 'd', kind: 'db', x: 520, y: 230, name: 'Shards', sub: '20,000 books', stack: 3, tone: 'warn' }, { id: 'e', kind: 'doc', x: 520, y: 375, name: 'Search engine', tone: 'warn' }, { id: 'b', kind: 'disk', x: 650, y: 90, name: 'Second region', tone: 'warn' },
    ],
    links: [{ from: 'u', to: 'cdn' }, { from: 'u', to: 'lb', flow: 0.3 }, { from: 'lb', to: 's' }, { from: 's', to: 'c' }, { from: 's', to: 'q' }, { from: 's', to: 'd' }, { from: 'q', to: 'e' }, { from: 'd', to: 'b' }],
  },
  needs: {
    caption: 'Each row on the right could have come out differently, and the drawing with it.',
    tables: [
      { id: 'f', x: 20, y: 60, w: 330, title: 'What it must do', cols: ['Functional'], rows: [['Find an e-book by its title'], ['Borrow a copy, if one is free'], ['Give it back, or let it run out']], marks: { '0': 'info', '1': 'info', '2': 'info' } },
      { id: 'x', x: 20, y: 250, w: 330, title: 'Agreed to leave out for now', cols: ['Extended'], rows: [['Wish lists'], ['Reviews'], ['Audiobooks']], marks: { '0': 'dim', '1': 'dim', '2': 'dim' } },
      { id: 'n', x: 375, y: 60, w: 330, title: 'How well it must do it', cols: ['Non-functional', 'Answer'], rows: [['Visits a day', '400,000'], ['Busiest second', '10 × average'], ['E-books', '2 million, 5 MB'], ['Where readers are', 'everywhere'], ['May it close?', 'never'], ['Loans we may lose', 'one hour']] },
    ],
  },
  sums: {
    caption: 'One database is too small for the busiest second, even before you leave any spare.',
    tables: [{ id: 't', x: 70, y: 50, w: 580, title: 'The sum on the whiteboard', cols: ['Step', 'Result'], rows: [['400,000 visits × 30 requests', `${n(day)} requests a day`], ['÷ 86,400 seconds', `${n(average)} a second on average`], ['× 10 at the busiest time', `${n(peak)} requests a second`], ['× 3 queries for each request', `${n(queries)} queries a second`], ['2 million e-books × 5 MB', '10 TB of files']], marks: { '3': 'info' } }],
    bars: [{ id: 'b', x: 70, y: 270, w: 580, title: 'Database queries a second', max: 12000, items: [{ name: 'Needed', v: queries, text: n(queries), tone: 'info' }, { name: 'One database', v: 3000, text: '3,000', tone: 'bad' }, { name: 'With a copy', v: 12000, text: '12,000', tone: 'ok' }] }],
  },
  data: {
    caption: 'A book is a title. A copy is something you can run out of. Copies 70 and 80 are out, and 71 is free.',
    tables: [
      { id: 'b', x: 30, y: 50, title: 'books', cols: ['id', 'title', 'file'], rows: [[7, 'The Salt Orchard', 'b/7.epub'], [8, 'Nine Small Rivers', 'b/8.epub']], marks: { '0': 'info' } },
      { id: 'c', x: 500, y: 50, w: 180, title: 'copies', cols: ['id', 'book_id'], rows: [[70, 7], [71, 7], [80, 8]], marks: { '0': 'info', '1': 'info' } },
      { id: 'l', x: 30, y: 220, w: 420, title: 'loans', cols: ['copy_id', 'member_id', 'due', 'returned'], rows: [[70, 412, '9 May', ''], [80, 95, '2 May', '28 April'], [80, 412, '20 May', '']], marks: { '0': 'warn', '2': 'warn', '1': 'dim' } },
      { id: 'a', x: 30, y: 355, w: 650, title: 'The calls a phone makes', cols: ['Call', 'Answer'], rows: [['GET /books?q=orchard', 'titles, and how many copies are free'], ['POST /loans', 'a loan, or 409 if every copy is out'], ['DELETE /loans/{id}', 'the copy is free again']] },
    ],
  },
  parts: {
    caption: 'Every part has a reason written under it. Follow a loan along the top, and a file along the bottom.',
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 230, name: 'Readers', sub: 'worldwide' }, { id: 's', kind: 'server', x: 250, y: 110, name: '4 servers', sub: '1,389 a second', stack: 3 }, { id: 'd', kind: 'db', x: 440, y: 110, name: 'Loans', sub: 'with a copy', stack: 2 }, { id: 'e', kind: 'doc', x: 630, y: 110, name: 'Search', sub: '2 million titles' },
      { id: 'c', kind: 'cloud', x: 250, y: 350, name: 'CDN', sub: 'near each reader' }, { id: 'f', kind: 'box', x: 440, y: 350, name: 'Object storage', sub: '10 TB' }, { id: 'b', kind: 'disk', x: 630, y: 350, name: 'Second place', sub: 'lose under an hour' },
    ],
    links: [{ from: 'u', to: 's', flow: 1, tone: 'info' }, { from: 's', to: 'd', flow: 1, tone: 'info' }, { from: 'd', to: 'e' }, { from: 'u', to: 'c', flow: 1, tone: 'ok' }, { from: 'c', to: 'f' }, { from: 'f', to: 'b', dash: true }, { from: 'd', to: 'b', dash: true }],
  },
  race: {
    caption: 'Both were told the copy was free, and both were told the truth. Only the database can settle it.',
    lanes: [{ id: 'l', x: 40, y: 20, w: 640, h: 420, span: 10, actors: ['Reader in Lima', 'Loans', 'Reader in Oslo'], msgs: [
      { from: 0, to: 1, t0: 0.4, t1: 1.1, label: 'is one free?' }, { from: 2, to: 1, t0: 1.2, t1: 1.9, label: 'is one free?' }, { from: 1, to: 0, t0: 2.2, t1: 2.9, label: 'yes, copy 71' }, { from: 1, to: 2, t0: 3, t1: 3.7, label: 'yes, copy 71' },
      { from: 0, to: 1, t0: 4.6, t1: 5.3, label: 'borrow it', tone: 'info' }, { from: 2, to: 1, t0: 5, t1: 5.7, label: 'borrow it', tone: 'info' }, { from: 1, to: 0, t0: 7, t1: 7.7, label: 'it’s yours', tone: 'ok' }, { from: 1, to: 2, t0: 8, t1: 8.7, label: '409, already out', tone: 'warn' }],
      bars: [{ actor: 1, t0: 5.7, t1: 7, tone: 'ok', label: 'one row allowed' }] }],
  },
  growth: {
    caption: 'With 30% kept spare, the copied database is full at about 2.2 times today’s readers.',
    plots: [{ id: 'p', x: 80, y: 50, w: 590, h: 330, title: 'Thousands of queries at the busiest second, with spare', xlabel: 'times today’s readers', ylabel: 'thousands', xmax: 5, ymax: 42, at: 12000 / (queries * 1.3), series: [
      { name: 'needed', tone: 'info', pts: times.map(k => [k, need(k)]) }, { name: 'with a copy', tone: 'warn', pts: [[0, 12], [5, 12]], dash: true }, { name: 'split into shards', tone: 'ok', pts: [[0, 40], [5, 40]], dash: true }] }],
  },
  page: {
    caption: 'One page. The right-hand column is what makes it useful in two years’ time.',
    tables: [{ id: 't', x: 20, y: 90, w: 680, title: 'Library, version 1', cols: ['What we were told', 'So we chose', 'Until'], rows: [['1,389 requests a second at peak', '4 servers', 'peak passes 1,538'], ['Licences are limited', 'a rule in the database', 'licences become unlimited'], ['Readers everywhere', 'a CDN', 'we serve one country'], ['Never closes', 'nothing stands alone', 'an hour’s closure is fine'], ['Lose an hour at most', 'a second place', 'a day’s loss is fine'], ['Two million titles', 'a search engine', 'the list is short'], ['Wish lists: perhaps later', 'nothing', 'readers ask for them']], marks: { '6': 'dim' } }],
  },
}
