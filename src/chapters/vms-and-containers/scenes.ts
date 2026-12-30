import type { SCell, Scene } from '../../scene/types.ts'

const memory = (vm: boolean): SCell[] => { const one: SCell[] = vm ? [{ t: 'os', tone: 'dim' }, { t: 'S', tone: 'info', solid: true }] : [{ t: 'S', tone: 'info', solid: true }]; return Array.from({ length: 32 }, (_, i) => one[i % one.length]) }
export const scenes: Record<string, Scene> = {
  laptop: {
    caption: 'Same code, two machines. One of them has an older library that nobody wrote down.',
    nodes: [{ id: 't', kind: 'laptop', x: 150, y: 110, name: 'Theo’s laptop', sub: 'library 3', tone: 'ok' }, { id: 'c', kind: 'doc', x: 360, y: 230, name: 'The new shop', sub: 'needs library 3' }, { id: 'r', kind: 'server', x: 580, y: 350, name: 'Rotterdam', sub: 'library 2', tone: 'bad' }],
    links: [{ from: 'c', to: 't', arrow: true, tone: 'ok', label: 'runs' }, { from: 'c', to: 'r', arrow: true, tone: 'bad', label: 'stops at once' }],
  },
  vm: {
    caption: 'Each virtual machine has its own kernel. The hypervisor hands out the real machine in slices.',
    tables: [
      { id: 'a', x: 40, y: 80, w: 200, title: 'Virtual machine 1', cols: ['What’s inside'], rows: [['Shop'], ['Library 3'], ['Its own kernel']], marks: { '2': 'info' } }, { id: 'b', x: 260, y: 80, w: 200, title: 'Virtual machine 2', cols: ['What’s inside'], rows: [['Report'], ['Library 2'], ['Its own kernel']], marks: { '2': 'info' } }, { id: 'c', x: 480, y: 80, w: 200, title: 'Virtual machine 3', cols: ['What’s inside'], rows: [['Partner’s code'], ['Anything it likes'], ['Its own kernel']], marks: { '2': 'info' } },
      { id: 'h', x: 40, y: 240, w: 640, title: 'Underneath', cols: ['Shared by all three'], rows: [['Hypervisor: shares out processors, memory and disk'], ['The real machine']] },
    ],
  },
  container: {
    caption: 'Three containers and one kernel. The files are separate; the kernel is shared.',
    tables: [
      { id: 'a', x: 40, y: 80, w: 200, title: 'Container 1', cols: ['What’s inside'], rows: [['Shop'], ['Library 3']] }, { id: 'b', x: 260, y: 80, w: 200, title: 'Container 2', cols: ['What’s inside'], rows: [['Report'], ['Library 2']] }, { id: 'c', x: 480, y: 80, w: 200, title: 'Container 3', cols: ['What’s inside'], rows: [['Partner’s code'], ['Anything it likes']] },
      { id: 'h', x: 40, y: 217, w: 640, title: 'Underneath', cols: ['Shared by all three'], rows: [['The host’s kernel'], ['The real machine']], marks: { '0': 'warn' } },
    ],
  },
  density: {
    caption: 'The same 32 GB. On the left, half of it runs operating systems. On the right, all of it runs the shop.',
    grids: [{ id: 'v', x: 50, y: 110, cols: 8, size: 34, title: '16 copies in virtual machines', cells: memory(true) }, { id: 'c', x: 400, y: 110, cols: 8, size: 34, title: '32 copies in containers', cells: memory(false) }],
    bars: [{ id: 'b', x: 50, y: 310, w: 622, title: 'Seconds before a new copy can serve a reader', items: [{ name: 'Virtual machine', v: 40, text: '40 s', tone: 'warn' }, { name: 'Container', v: 2, text: '2 s', tone: 'ok' }] }],
  },
  greedy: {
    caption: 'The report asked for every core and got most of them. No rule said it couldn’t.',
    bars: [{ id: 'n', x: 60, y: 80, w: 600, title: 'Host processor, no limits', max: 16, items: [{ name: 'Report, 40 workers', v: 10.8, text: '10.8 cores', tone: 'bad' }, { name: 'Shop, 19 copies', v: 5.2, text: '5.2 of 9.5', tone: 'warn' }] }, { id: 'l', x: 60, y: 230, w: 600, title: 'Each worker held to 0.1 cores', max: 16, items: [{ name: 'Report, 40 workers', v: 4, text: '4 cores', tone: 'plain' }, { name: 'Shop, 19 copies', v: 9.5, text: '9.5 of 9.5', tone: 'ok' }] }],
  },
  walls: {
    caption: 'Trust decides the wall. The shop’s own programs share a kernel; the partner’s code gets its own.',
    zones: [{ id: 'z', x: 30, y: 40, w: 660, h: 360, name: 'One host in Rotterdam' }, { id: 'v', x: 470, y: 110, w: 190, h: 230, name: 'Virtual machine', tone: 'info' }],
    nodes: [{ id: 's', kind: 'shop', x: 130, y: 220, name: 'Shop', sub: 'container' }, { id: 'r', kind: 'doc', x: 320, y: 220, name: 'Report', sub: 'container, held back' }, { id: 'p', kind: 'laptop', x: 565, y: 220, name: 'Partner’s code', sub: 'its own kernel' }],
    links: [{ from: 'p', to: 'r', cut: true, label: 'can’t reach' }],
  },
}
