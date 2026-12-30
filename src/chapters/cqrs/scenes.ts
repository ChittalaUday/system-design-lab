import type { Scene } from '../../scene/types.ts'
export const scenes: Record<string, Scene> = {
  every: {
    caption: 'Nobody can finish paying until the chart has been added up again, from the very first sale.',
    nodes: [{ id: 'b', kind: 'users', x: 90, y: 220, name: 'Buyers', sub: 'waiting to pay' }, { id: 'c', kind: 'shop', x: 300, y: 220, name: 'Checkout', stack: 6, tone: 'warn', fill: 0.9 }, { id: 'd', kind: 'db', x: 580, y: 220, name: 'Database', sub: '20 million sale lines', fill: 1, tone: 'bad', stack: 7 }],
    links: [{ from: 'b', to: 'c', flow: 1 }, { from: 'c', to: 'd', flow: 1, bend: -46, label: 'save one sale' }, { from: 'c', to: 'd', flow: 3, tone: 'bad', bend: 46, label: 'add up all sales' }],
  },
  shapes: {
    caption: 'The same facts in two shapes. The left one is safe to add to. The right one is ready to show.',
    tables: [{ id: 'w', x: 30, y: 90, w: 320, title: 'For writing: one line for each sale', cols: ['Sale', 'Book', 'Copies', 'Paid'], rows: [[90341, 'Fog', 1, '£12.00'], [90342, 'Salt Orchard', 2, '£29.98'], [90343, 'Salt Orchard', 1, '£14.99'], [90344, 'Rivers', 1, '£9.00'], ['...', '', '', '']] }, { id: 'r', x: 430, y: 90, w: 260, title: 'For reading: the chart itself', cols: ['Place', 'Book', 'Sold'], rows: [[1, 'Salt Orchard', '48,210'], [2, 'Fog', '31,077'], [3, 'Rivers', '20,450']] }],
    nodes: [{ id: 'c', kind: 'shop', x: 190, y: 320, name: 'Checkout', sub: 'commands' }, { id: 'p', kind: 'laptop', x: 560, y: 320, name: 'Chart page', sub: 'queries' }],
  },
  ways: {
    caption: 'Work for the database in one hour, with 60 sales and 400 looks a minute. One full count takes 2 seconds.',
    bars: [{ id: 'b', x: 60, y: 110, w: 600, title: 'Seconds of work in an hour', items: [{ name: 'Count at every look', v: 48000, text: '48,000 s', tone: 'bad' }, { name: 'Count at every sale', v: 7200, text: '7,200 s', tone: 'warn' }, { name: 'Count every 10 minutes', v: 12, text: '12 s', tone: 'ok' }, { name: 'Add each sale on, 12 ms', v: 43, text: '43 s', tone: 'ok' }] }],
    texts: [{ id: 't', x: 60, y: 250, t: 'An hour has 3,600 seconds, so one core can’t finish either of the top two.', size: 'md' }, { id: 'u', x: 60, y: 274, t: 'The bottom two show an answer that’s slightly old.', size: 'md' }],
  },
  behind: {
    caption: 'For half a second the chart is missing this sale. That gap is always there. You decide how wide it may get.',
    lanes: [{ id: 'l', x: 50, y: 30, w: 620, h: 390, span: 10, actors: ['Checkout', 'Main tables', 'Updater', 'Read tables'], msgs: [
      { from: 0, to: 1, t0: 0.6, t1: 1.5, label: 'sale', tone: 'info' }, { from: 1, to: 0, t0: 1.9, t1: 2.8, label: 'paid', tone: 'ok' }, { from: 1, to: 2, t0: 2, t1: 3, label: 'sale 90342' }, { from: 2, to: 3, t0: 6.6, t1: 7.6, label: '+2 copies', tone: 'ok' }],
      bars: [{ actor: 2, t0: 3, t1: 6.6, tone: 'info', label: 'gathers' }, { actor: 3, t0: 1.5, t1: 7.6, tone: 'warn', label: 'behind' }] }],
  },
  own: {
    caption: 'The buyer reads her own order from the main tables, one small read. Everyone else reads the copy.',
    nodes: [{ id: 'b', kind: 'user', x: 90, y: 110, name: 'The buyer', sub: 'just paid' }, { id: 'o', kind: 'users', x: 90, y: 330, name: 'Everyone else' }, { id: 'd', kind: 'db', x: 580, y: 110, name: 'Main tables', sub: 'exact', tone: 'ok' }, { id: 'r', kind: 'cache', x: 580, y: 330, name: 'Read tables', sub: '0.5 s behind' }],
    links: [{ from: 'b', to: 'd', arrow: true, tone: 'ok', flow: 0.5, label: 'my orders' }, { from: 'o', to: 'r', arrow: true, flow: 2, label: 'the chart' }, { from: 'd', to: 'r', dash: true, arrow: true, label: 'updater' }],
  },
  events: {
    caption: 'One list of events feeds as many read tables as you like. A new page gets its own, built from the beginning.',
    nodes: [{ id: 'c', kind: 'shop', x: 70, y: 220, name: 'Checkout', sub: 'commands' }, { id: 'e', kind: 'disk', x: 270, y: 220, name: 'Sale events', sub: 'the truth', tone: 'info' }, { id: 'a', kind: 'cache', x: 520, y: 80, name: 'Chart', sub: '0.5 s behind' }, { id: 'm', kind: 'db', x: 520, y: 220, name: 'Sales report', sub: '1 min behind' }, { id: 's', kind: 'doc', x: 520, y: 365, name: 'Search', sub: 'being built, 40%', tone: 'warn' }],
    links: [{ from: 'c', to: 'e', arrow: true, flow: 1 }, { from: 'e', to: 'a', arrow: true, flow: 1 }, { from: 'e', to: 'm', arrow: true, flow: 1 }, { from: 'e', to: 's', arrow: true, flow: 2.5, label: 'replay' }],
  },
  now: {
    caption: 'Four pages, four limits. Only the last two needed read tables of their own.',
    tables: [{ id: 't', x: 60, y: 110, w: 600, title: 'How old may each page be?', cols: ['Page', 'Limit', 'Read from', 'If it’s older'], rows: [['Stock at checkout', '0 s', 'main tables', 'never happens'], ['My orders', '0 s', 'main tables', 'never happens'], ['Bestseller chart', '2 s', 'read tables', 'show its time'], ['Search', '1 min', 'search index', 'show it, warn us']], marks: { '0': 'info', '1': 'info' } }],
  },
}
