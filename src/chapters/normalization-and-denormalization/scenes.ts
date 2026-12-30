import type { Scene, STable, Tone } from '../../scene/types.ts'

const t = (id: string, x: number, y: number, title: string, cols: string[], rows: string[], marks: Record<string, Tone> = {}, w?: number): STable => ({ id, x, y, title, cols, rows: rows.map(r => r.split('|')), marks, ...(w ? { w } : {}) })
export const scenes: Record<string, Scene> = {
  wide: {
    caption: 'After the rename. Three rows were changed. Two had been typed differently, so they weren’t.',
    tables: [t('w', 40, 80, 'Orders', ['Order', 'Reader', 'Town', 'Title', 'Publisher', 'Paid'], ['101|R1|Leeds|The Salt Orchard|Tern & Vale|£14.99', '101|R1|Leeds|A Field Guide to Fog|Moth Press|£9.99', '102|R2|Ely|The Salt Orchard|Tern Bks|£14.99', '103|R3|Rotterdam|Nine Small Rivers|Tern & Vale|£8.99', '104|R1|Leeds|Nine Small Rivers|Tern Books Ltd|£8.99', '105|R4|Hull|Daughters-in-Law|Old Mill|£11.99', '106|R2|Ely|The Salt Orchard|Tern & Vale|£9.99'], { '0,4': 'ok', '3,4': 'ok', '6,4': 'ok', '2,4': 'bad', '4,4': 'bad' }, 640)],
    texts: [{ id: 'q', x: 360, y: 320, align: 'middle', t: '“How many Tern & Vale books did we sell?” The report says three. It was five.', size: 'md', tone: 'bad' }],
  },
  odd: {
    caption: 'Three everyday jobs, and three ways for one wide table to get them wrong.',
    tables: [
      t('u', 60, 70, 'Update: the same fact in five places', ['Order', 'Title', 'Publisher'], ['101|The Salt Orchard|Tern & Vale', '102|The Salt Orchard|Tern Bks'], { '1,2': 'bad' }, 600),
      t('i', 60, 200, 'Insert: no order yet, so no row', ['Order', 'Title', 'Publisher'], ['?|Low Water|Moth Press'], { '0,0': 'bad' }, 600),
      t('d', 60, 310, 'Delete: cancel order 105, and the book goes too', ['Order', 'Title', 'Publisher'], ['105|Daughters-in-Law|Old Mill'], { '0': 'bad' }, 600),
    ],
  },
  dep: {
    caption: 'An arrow means “once you know this, you know that”. Each place an arrow starts is a table waiting to be made.',
    nodes: [{ id: 'o', kind: 'doc', x: 90, y: 90, name: 'Order', tone: 'info' }, { id: 'r', kind: 'user', x: 340, y: 90, name: 'Reader', tone: 'info' }, { id: 't', kind: 'box', x: 600, y: 90, name: 'Town' }, { id: 'ob', kind: 'key', x: 90, y: 225, name: 'Order + book', tone: 'info' }, { id: 'p', kind: 'box', x: 340, y: 225, name: 'Price paid' }, { id: 'b', kind: 'book', x: 90, y: 360, name: 'Book', tone: 'info' }, { id: 'ti', kind: 'box', x: 600, y: 245, name: 'Title, price' }, { id: 'pu', kind: 'shop', x: 340, y: 360, name: 'Publisher', tone: 'info' }, { id: 'n', kind: 'box', x: 600, y: 380, name: 'Its name' }],
    links: [{ from: 'o', to: 'r', arrow: true }, { from: 'r', to: 't', arrow: true }, { from: 'ob', to: 'p', arrow: true }, { from: 'b', to: 'ti', arrow: true }, { from: 'b', to: 'pu', arrow: true }, { from: 'pu', to: 'n', arrow: true }],
  },
  forms: {
    caption: 'Each form keeps the rules before it and adds one more.',
    tables: [
      t('f', 40, 60, 'The normal forms', ['Form', 'The rule it adds', 'What moves at Inkwell'], ['1NF|one value in each cell|“B1, B2” becomes two rows', '2NF|nothing depends on part of a key|title and reader move out', '3NF|nothing depends on a non-key column|town and publisher name move out', 'BCNF|only keys decide anything|rarely differs from 3NF'], {}, 640),
      t('b', 40, 250, 'Not yet 1NF', ['Order', 'Books'], ['101|B1, B2', '102|B1'], { '0,1': 'bad' }, 270),
      t('a', 410, 250, '1NF', ['Order', 'Book'], ['101|B1', '101|B2', '102|B1'], { '0': 'ok', '1': 'ok' }, 270),
    ],
  },
  tidy: {
    caption: 'The name is written once. The other tables say P1, and look it up.',
    tables: [
      t('l', 30, 60, 'Order lines', ['Order', 'Book', 'Paid'], ['101|B1|£14.99', '101|B2|£9.99', '102|B1|£14.99', '103|B3|£8.99', '104|B3|£8.99', '105|B4|£11.99', '106|B1|£9.99'], {}, 190),
      t('o', 265, 60, 'Orders', ['Order', 'Reader'], ['101|R1', '102|R2', '103|R3', '104|R1', '105|R4', '106|R2'], {}, 160),
      t('r', 470, 60, 'Readers', ['Reader', 'Town'], ['R1|Leeds', 'R2|Ely', 'R3|Rotterdam', 'R4|Hull'], {}, 200),
      t('b', 30, 290, 'Books', ['Book', 'Title', 'Price', 'Publisher'], ['B1|The Salt Orchard|£14.99|P1', 'B2|A Field Guide to Fog|£9.99|P2', 'B3|Nine Small Rivers|£8.99|P1', 'B4|Daughters-in-Law|£11.99|P3'], { '0,3': 'info', '2,3': 'info' }, 395),
      t('p', 470, 290, 'Publishers', ['Publisher', 'Name'], ['P1|Tern & Vale', 'P2|Moth Press', 'P3|Old Mill'], { '0': 'ok' }, 200),
    ],
  },
  paid: {
    caption: 'Price is about the book today. Paid is about one sale, and never changes again.',
    tables: [t('b', 60, 90, 'Books', ['Title', 'Price'], ['The Salt Orchard|£16.99'], { '0,1': 'info' }, 600), t('l', 60, 210, 'Order lines', ['Order', 'Title', 'Paid'], ['101|The Salt Orchard|£14.99', '102|The Salt Orchard|£14.99', '106|The Salt Orchard|£9.99'], { '0,2': 'ok', '1,2': 'ok', '2,2': 'ok' }, 600)],
  },
  copy: {
    caption: 'One copied column halves the work of the busiest page. Two more rows have to change when P1 changes its name.',
    tables: [t('b', 40, 60, 'Books, with a copy of the name', ['Book', 'Title', 'Publisher', 'Its name'], ['B1|The Salt Orchard|P1|Tern & Vale', 'B2|A Field Guide to Fog|P2|Moth Press', 'B3|Nine Small Rivers|P1|Tern & Vale'], { '0,3': 'info', '1,3': 'info', '2,3': 'info' }, 400), t('p', 490, 60, 'Publishers', ['Publisher', 'Name'], ['P1|Tern & Vale', 'P2|Moth Press', 'P3|Old Mill'], { '0': 'ok' }, 190)],
    bars: [{ id: 'r', x: 60, y: 220, w: 600, title: 'Lookups a second on sale day, 6,000 book pages', max: 12400, limit: 10000, items: [{ name: 'All in 3NF', v: 12400, text: '12,400', tone: 'bad' }, { name: 'One copy', v: 6400, text: '6,400', tone: 'ok' }] }, { id: 'w', x: 60, y: 330, w: 600, title: 'Rows changed by one rename', max: 3, items: [{ name: 'All in 3NF', v: 1, text: '1' }, { name: 'One copy', v: 3, text: '3', tone: 'warn' }] }],
  },
}
