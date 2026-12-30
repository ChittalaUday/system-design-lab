import type { Kind, Scene, SLink, SNode } from '../../scene/types.ts'

const SYS: [string, string, Kind][] = [['s', 'Shop', 'shop'], ['p', 'Partners', 'users'], ['w', 'Warehouse', 'van'], ['a', 'Accounts', 'doc'], ['m', 'Mailer', 'laptop']]
const ring = (k: number) => { const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5; return { x: Math.round(360 + 230 * Math.cos(a)), y: Math.round(225 + 170 * Math.sin(a)) } }
const around = (f: (id: string) => Partial<SNode> = () => ({})): SNode[] => SYS.map(([id, name, kind], k) => ({ id, name, kind, ...ring(k), ...f(id) }))
const pairs: SLink[] = SYS.flatMap(([a], i) => SYS.slice(i + 1).map(([b]) => ({ from: a, to: b })))
const row = (f: (id: string) => Partial<SNode> = () => ({})): SNode[] => SYS.map(([id, name, kind], k) => ({ id, name, kind, x: 80 + k * 140, y: 330, ...f(id) }))

export const scenes: Record<string, Scene> = {
  queue: {
    caption: 'Fourteen changes from five teams, and one person who can make them.',
    grids: [{ id: 'q', x: 180, y: 90, cols: 7, wide: 50, size: 50, title: 'Asked for, not done', cells: ['shop', 'mail', 'shop', 'trade', 'mail', 'pick', 'shop', 'shop', 'mail', 'tax', 'shop', 'mail', 'trade', 'mail'].map((t, i) => ({ t, tone: t === 'shop' ? 'info' as const : 'plain' as const, solid: i === 0 })) }],
    nodes: [{ id: 't', kind: 'user', x: 620, y: 140, name: 'Theo', sub: 'on holiday', tone: 'warn' }, { id: 'm', kind: 'user', x: 80, y: 140, name: 'Mara', sub: 'asked on 2 May' }], links: [{ from: 'm', to: 't' }],
    texts: [{ id: 'n', x: 180, y: 222, t: 'One release takes nearly two days, because all nine rules are tested.', size: 'md' }],
  },
  tangle: { caption: 'Five systems, each talking to the other four in their own way. That’s twenty adapters.', nodes: around(), links: pairs },
  hub: { caption: 'With a bus in the middle, each system learns one language. Five adapters do the work of twenty.', nodes: [...around(), { id: 'b', kind: 'lb', x: 360, y: 225, name: 'Bus', tone: 'info' }], links: SYS.map(([id]) => ({ from: 'b', to: id, flow: 0.8 })) },
  stuffed: {
    caption: 'Three rules that belong to everyone, and six that each belong to one team.',
    tables: [{ id: 't', x: 90, y: 45, w: 540, title: 'What lives in the bus after two years', cols: ['Rule', 'Who needs it', 'Changes'], rows: [['routing', 'all five', 'rarely'], ['addresses', 'shop, partners, warehouse', 'rarely'], ['currency', 'shop, partners, accounts', 'rarely'], ['gift wrap', 'shop', 'every week'], ['email wording', 'mailer', 'every week'], ['free delivery', 'shop', 'every week or two'], ['trade discount', 'partners', 'every two weeks'], ['picking order', 'warehouse', 'monthly'], ['refund limit', 'accounts', 'monthly']], marks: { '0': 'info', '1': 'info', '2': 'info' } }],
    bars: [{ id: 'b', x: 90, y: 330, w: 540, title: 'Days to release one change, by rules in the bus', max: 2, items: [{ name: '3 rules', v: 0.95, text: '0.95', tone: 'ok' }, { name: '9 rules', v: 1.85, text: '1.85', tone: 'warn' }] }],
  },
  stopped: {
    caption: 'A mistake in the price of gift wrap. Both copies of the bus have it, so everything stops.',
    nodes: [{ id: 'b1', kind: 'lb', x: 270, y: 90, name: 'Bus, copy 1', sub: 'gift wrap fault', off: true }, { id: 'b2', kind: 'lb', x: 450, y: 90, name: 'Bus, copy 2', sub: 'gift wrap fault', off: true }, ...row(() => ({ sub: 'cut off', tone: 'warn' }))],
    links: SYS.map(([id], i) => ({ from: i < 3 ? 'b1' : 'b2', to: id, cut: true })),
  },
  home: {
    caption: 'Each rule goes home to the team that owns it. The bus keeps the three that nobody owns alone.',
    zones: [{ id: 'z', x: 190, y: 15, w: 340, h: 165, name: 'The bus: routing, addresses, currency' }],
    nodes: [{ id: 'b', kind: 'lb', x: 360, y: 118, name: 'Bus', tone: 'info' }, ...row().map(n => ({ ...n, y: 270 }))],
    links: SYS.map(([id]) => ({ from: 'b', to: id, flow: 0.8 })),
    grids: [['r', 'gift wrap', 'free delivery'], ['p', 'trade disc.'], ['w', 'picking'], ['a', 'refunds'], ['m', 'wording']].map(([id, ...t], k) => ({ id: 'g' + id, x: 80 + k * 140 - 52, y: 335, cols: 1, wide: 104, size: 28, cells: t.map(x => ({ t: x, tone: 'ok' as const })) })),
  },
}
