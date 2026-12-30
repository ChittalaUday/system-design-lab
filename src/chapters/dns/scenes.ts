import type { SCell, Scene } from '../../scene/types.ts'

// 40 resolvers whose 24-hour copies run out evenly through the day, seen 12 hours after the move.
const saturday: SCell[] = Array.from({ length: 40 }, (_, i) => { const left = Math.round(((i * 17) % 40) * 0.6 + 0.5) - 12; return left > 0 ? { t: `${left}h`, tone: 'warn' } : { t: 'new', tone: 'ok' } })
export const scenes: Record<string, Scene> = {
  weekend: {
    caption: 'Theo’s phone finds the new server. Half the readers are still being sent to the one he switched off.',
    nodes: [{ id: 't', kind: 'phone', x: 90, y: 100, name: 'Theo’s phone', sub: 'works fine' }, { id: 'a', kind: 'users', x: 90, y: 235, name: 'Some readers' }, { id: 'b', kind: 'users', x: 90, y: 375, name: 'Other readers', sub: '“Is the shop closed?”' }, { id: 'n', kind: 'server', x: 590, y: 130, name: 'New server', sub: '198.51.100.7', tone: 'ok', fill: 0.3 }, { id: 'o', kind: 'server', x: 590, y: 345, name: 'Old server', sub: '192.0.2.20', off: true }],
    links: [{ from: 't', to: 'n', flow: 1, tone: 'ok' }, { from: 'a', to: 'n', flow: 1.4, tone: 'ok' }, { from: 'b', to: 'o', cut: true }],
  },
  walk: {
    caption: 'Each server knows only who to ask next. The resolver does the walking, so the reader doesn’t have to.',
    lanes: [{ id: 'l', x: 20, y: 10, w: 680, h: 440, span: 10.4, actors: ['Reader', 'Resolver', 'Root', '.example', 'Inkwell’s'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 0.9, label: 'shop?' }, { from: 1, to: 2, t0: 1.3, t1: 2.1, label: 'shop?', tone: 'info' }, { from: 2, to: 1, t0: 2.3, t1: 3.1, label: 'ask .example' },
      { from: 1, to: 3, t0: 3.5, t1: 4.5, label: 'shop.inkwell.example?', tone: 'info' }, { from: 3, to: 1, t0: 4.7, t1: 5.7, label: 'ask Inkwell’s server' }, { from: 1, to: 4, t0: 6.1, t1: 7.3, label: 'shop.inkwell.example?', tone: 'info' }, { from: 4, to: 1, t0: 7.5, t1: 8.7, label: '198.51.100.7, for 4 hours', tone: 'ok' }, { from: 1, to: 0, t0: 9.2, t1: 9.9, label: '198.51.100.7', tone: 'ok' }] }],
  },
  records: {
    caption: 'One zone, one owner, several kinds of record. The TTL is part of each record.',
    tables: [{ id: 't', x: 30, y: 70, w: 660, title: 'The zone inkwell.example', cols: ['Name', 'Type', 'Says', 'TTL'], rows: [['shop', 'A', 'the IPv4 address is 198.51.100.7', '4 h'], ['shop', 'AAAA', 'the IPv6 address is 2001:db8::7', '4 h'], ['www', 'CNAME', 'look up “shop” instead', '4 h'], ['@', 'MX', 'mail goes to mail.hosting-a.example', '4 h'], ['@', 'NS', 'these servers speak for this zone', '24 h'], ['@', 'TXT', 'any note, often proof of ownership', '1 h']], marks: { '0,3': 'info', '1,3': 'info', '2,3': 'info', '3,3': 'info', '4,3': 'info', '5,3': 'info' } }],
    texts: [{ id: 'a', x: 30, y: 262, t: '@ means the zone itself: inkwell.example', size: 'md' }],
  },
  zones: {
    caption: 'Responsibility is handed down. Each owner edits their own zone and nobody else’s.',
    zones: [{ id: 'r', x: 20, y: 14, w: 680, h: 432, name: 'The root zone: who looks after .example, .com, .uk…' }, { id: 'e', x: 60, y: 60, w: 600, h: 366, name: 'The .example zone: who looks after inkwell.example', tone: 'info' }, { id: 'i', x: 100, y: 108, w: 380, h: 298, name: 'Inkwell’s zone', tone: 'ok' }],
    nodes: [{ id: 'a', kind: 'doc', x: 190, y: 210, name: 'shop', sub: 'subdomain' }, { id: 'b', kind: 'doc', x: 380, y: 210, name: 'www', sub: 'subdomain' }, { id: 'c', kind: 'doc', x: 285, y: 330, name: 'warehouse', sub: 'subdomain' }, { id: 'd', kind: 'lock', x: 570, y: 260, name: 'Someone else', sub: 'fog.example' }],
  },
  copies: {
    caption: 'Saturday, 12 hours after the move. Each square is a resolver, with the time left on its old copy.',
    grids: [{ id: 'g', x: 110, y: 80, cols: 10, size: 50, title: '40 resolvers, told on Friday to keep the answer for 24 hours', cells: saturday }],
    texts: [{ id: 'a', x: 110, y: 320, t: `${saturday.filter(c => c.tone === 'warn').length} of 40 still send readers to the old server.`, size: 'md', tone: 'warn' }, { id: 'b', x: 110, y: 345, t: 'Nothing Theo does now can reach them.', size: 'md' }],
  },
  outage: {
    caption: 'The shop is healthy. Its name can’t be found, and to a reader that’s the same as being closed.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 130, name: 'Readers', sub: '“Can’t find the site”', tone: 'bad' }, { id: 'r', kind: 'lb', x: 290, y: 130, name: 'Resolver', sub: 'its copy ran out', tone: 'warn' }, { id: 'a', kind: 'doc', x: 590, y: 80, name: 'Name server A', sub: 'not answering', off: true }, { id: 'b', kind: 'doc', x: 590, y: 230, name: 'Name server B', sub: 'another company', tone: 'ok' }, { id: 's', kind: 'shop', x: 290, y: 360, name: 'The shop', sub: 'perfectly well', tone: 'ok' }],
    links: [{ from: 'u', to: 'r' }, { from: 'r', to: 'a', cut: true }, { from: 'r', to: 'b', flow: 1, tone: 'ok', label: 'ask the other one' }, { from: 'u', to: 's', dash: true, label: 'no address, no visit' }],
  },
  plan: {
    caption: 'Shorten, wait, move, wait, switch off. Only the middle step is work.',
    tables: [{ id: 't', x: 50, y: 60, w: 620, title: 'The plan for next time', cols: ['When', 'Do', 'Then wait for'], rows: [['The day before', 'Cut the TTL to 5 minutes', 'every 24-hour copy to run out'], ['Friday, 10:00', 'Point the name at the new server', 'the 5-minute copies'], ['Friday, 10:30', 'Watch the old server’s visits fall', 'the stragglers'], ['Saturday', 'Switch the old server off', ''], ['Saturday', 'Put the TTL back to 4 hours', '']], marks: { '1': 'info' } }],
    bars: [{ id: 'b', x: 50, y: 260, w: 620, title: 'Longest a reader could be sent to the old address', items: [{ name: 'Theo’s first move', v: 1440, text: '24 hours', tone: 'bad' }, { name: 'With the plan', v: 5, text: '5 minutes', tone: 'ok' }] }],
  },
}
