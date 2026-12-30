import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  flood: {
    caption: 'The database and its backups were careful neighbours. They got wet together.',
    zones: [{ id: 'z', x: 250, y: 60, w: 440, h: 330, name: 'Leeds data centre', tone: 'bad' }],
    nodes: [{ id: 'u', kind: 'users', x: 90, y: 225, name: 'Readers', sub: 'no page loads' }, { id: 'w', kind: 'server', x: 350, y: 225, name: 'Shop', off: true }, { id: 'd', kind: 'db', x: 580, y: 140, name: 'Orders', sub: 'under water', off: true, tone: 'bad' }, { id: 'b', kind: 'disk', x: 580, y: 310, name: 'Backups', sub: 'under water', off: true, tone: 'bad' }],
    links: [{ from: 'u', to: 'w', cut: true }, { from: 'w', to: 'd', tone: 'dim' }, { from: 'd', to: 'b', tone: 'dim', label: 'every night' }],
  },
  twoclocks: {
    caption: 'Look back from the flood to see what’s lost. Look forward to see how long you’re closed.',
    grids: [{ id: 'g', x: 48, y: 170, cols: 24, size: 26, title: 'Each square is an hour', cells: Array.from({ length: 24 }, (_, i) => i === 3 ? { t: 'B', tone: 'ok' as const, solid: true } : i < 3 ? {} : i < 12 ? { t: '–', tone: 'warn' as const } : i === 12 ? { t: '!', tone: 'bad' as const, solid: true } : i < 22 ? { t: 'x', tone: 'bad' as const } : { tone: 'ok' as const }) }],
    texts: [
      { id: 'a', x: 126, y: 226, t: 'B, last backup', tone: 'ok' }, { id: 'f', x: 360, y: 226, t: '!, flood', tone: 'bad' }, { id: 'o', x: 672, y: 226, t: 'open again', tone: 'ok', align: 'end' },
      { id: 'l', x: 152, y: 120, t: '9 hours of orders lost', size: 'md' }, { id: 'r', x: 400, y: 120, t: '10 hours closed', size: 'md' },
      { id: 'p', x: 152, y: 290, t: 'Recovery point:\nhow old may the\ndata be?', size: 'md' }, { id: 't', x: 400, y: 290, t: 'Recovery time:\nhow long may the\nshop be closed?', size: 'md' },
    ],
  },
  sites: {
    caption: 'What’s ready and waiting decides how soon you reopen. The hours here are Inkwell’s own estimates.',
    bars: [{ id: 'h', x: 70, y: 70, w: 580, title: 'Hours until the shop is open again', items: [{ name: 'Backups only', v: 18, text: '18 h', tone: 'bad' }, { name: 'Cold site', v: 10, text: '10 h', tone: 'warn' }, { name: 'Warm site', v: 1.4, text: '1.4 h', tone: 'ok' }, { name: 'Hot site', v: 0.35, text: '21 min', tone: 'ok' }] }, { id: 'c', x: 70, y: 250, w: 580, title: 'Cost a month', items: [{ name: 'Backups only', v: 0, text: '£0 standby', tone: 'plain' }, { name: 'Cold site', v: 600, text: '£600', tone: 'plain' }, { name: 'Warm site', v: 2500, text: '£2,500', tone: 'plain' }, { name: 'Hot site', v: 6000, text: '£6,000', tone: 'plain' }] }],
  },
  mistake: {
    caption: 'The hot copy is quick and obedient. It deletes everything too, a second later.',
    nodes: [{ id: 't', kind: 'laptop', x: 90, y: 220, name: 'A script', sub: 'wrong window' }, { id: 'l', kind: 'db', x: 310, y: 220, name: 'Leeds', sub: '0 orders', tone: 'bad' }, { id: 'r', kind: 'db', x: 580, y: 110, name: 'Hot copy', sub: '0 orders', tone: 'bad' }, { id: 'b', kind: 'disk', x: 580, y: 340, name: 'Backup, 2 h old', sub: '49,760 orders', tone: 'ok' }],
    links: [{ from: 't', to: 'l', arrow: true, tone: 'bad', label: 'delete all' }, { from: 'l', to: 'r', arrow: true, flow: 1.5, tone: 'bad', label: 'delete all' }, { from: 'l', to: 'b', dash: true, label: 'copied earlier' }],
  },
  untested: {
    caption: 'Every backup arrived on time. Only the ones somebody loaded are known to be any good.',
    grids: [{ id: 'g', x: 108, y: 110, cols: 14, size: 36, title: 'Two weeks of nightly backups', cells: Array.from({ length: 14 }, (_, i) => i === 2 ? { t: '✓', tone: 'ok' as const, solid: true } : i === 13 ? { t: '✕', tone: 'bad' as const, solid: true } : { t: '?' }) }],
    tables: [{ id: 't', x: 108, y: 210, w: 504, title: 'What the dashboard said last night', cols: ['Check', 'Result', 'Does it prove anything?'], rows: [['Job ran', 'yes', 'no'], ['File arrived', 'yes', 'no'], ['File loads', 'not checked', 'yes'], ['Orders are in it', 'not checked', 'yes']], marks: { '2': 'warn', '3': 'warn' } }],
  },
  plan: {
    caption: 'A small live copy for floods, older backups for mistakes, and a spare machine that keeps both honest.',
    zones: [{ id: 'zr', x: 400, y: 30, w: 300, h: 400, name: 'Rotterdam', tone: 'ok' }],
    nodes: [{ id: 'l', kind: 'db', x: 110, y: 230, name: 'Leeds', sub: 'takes the orders' }, { id: 'w', kind: 'db', x: 540, y: 110, name: 'Warm copy', sub: 'a minute behind', tone: 'ok' }, { id: 'b', kind: 'disk', x: 480, y: 330, name: 'Backups', sub: 'every 2 hours' }, { id: 's', kind: 'laptop', x: 640, y: 330, name: 'Practice', sub: 'every 3rd day', tone: 'info' }],
    links: [{ from: 'l', to: 'w', flow: 1.5, tone: 'ok', label: 'every order' }, { from: 'l', to: 'b', flow: 0.4, label: 'a full set' }, { from: 'b', to: 's', arrow: true, tone: 'info' }],
  },
}
