import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  jam: {
    caption: 'Her post became nine million jobs. The next one in the queue belongs to somebody with 40 followers.',
    nodes: [{ id: 'n', kind: 'user', x: 90, y: 110, name: 'The novelist', sub: '9 million followers' }, { id: 'm', kind: 'user', x: 90, y: 330, name: 'A member', sub: '40 followers' }, { id: 'q', kind: 'queue', x: 330, y: 220, name: 'Copies to make', sub: '9,000,040', stack: 5, tone: 'bad' }, { id: 'f', kind: 'users', x: 600, y: 220, name: 'Followers', sub: 'a minute and a half behind', tone: 'warn' }],
    links: [{ from: 'n', to: 'q', flow: 3, tone: 'bad', label: '9,000,000' }, { from: 'm', to: 'q', flow: 0.3, label: '40, at the back' }, { from: 'q', to: 'f', flow: 1, label: '100,000 a second' }],
  },
  needs: {
    caption: 'What members do on the left, how well it has to work on the right. The feed may be a little late; it may not be slow.',
    tables: [
      { id: 'f', x: 30, y: 60, w: 310, title: 'Members can', cols: ['Need', 'Detail'], rows: [['Post', '280 characters, a picture'], ['Follow', 'and stop following'], ['Read a feed', 'newest 20, then more'], ['Repost', 'with a note'], ['Search', 'posts and people']], marks: { '2': 'info' } },
      { id: 'n', x: 380, y: 60, w: 310, title: 'How well', cols: ['Quality', 'Target'], rows: [['Open a feed', '99 in 100 in 200 ms'], ['New posts', 'there in 5 seconds'], ['A lost post', 'never'], ['A late post', 'acceptable'], ['A like count', 'may be a bit off']], marks: { '0': 'info', '1': 'info' } },
      { id: 'a', x: 30, y: 275, w: 660, title: 'The calls', cols: ['Call', 'What it does'], rows: [['POST /posts', 'write a post, get its ID back'], ['PUT /follows/88', 'follow member 88; DELETE to stop'], ['GET /feed?before=7204…', 'the 20 posts older than this one']] },
    ],
  },
  sums: {
    caption: 'Few posts are written and many feeds are read. The copies in between are the big number.',
    tables: [{ id: 't', x: 40, y: 45, w: 640, title: 'A busy evening, at five times the average', cols: ['What', 'Sum', 'Result'], rows: [['Posts', '5 million a day ÷ 86,400 × 5', '300 a second'], ['Feeds opened', '100 million a day ÷ 86,400 × 5', '6,000 a second'], ['Text stored', '5 million × 300 bytes', '1.5 GB a day'], ['Pictures stored', '500,000 × 200 KB', '100 GB a day'], ['Feeds sent', '100 million × 20 × 300 bytes', '56 Mbit/s on average']] }],
    bars: [{ id: 'b', x: 40, y: 260, w: 640, title: 'Copies a second, if every post is copied to every follower', items: [{ name: 'Members (300 posts × 40)', v: 12000, text: '12,000' }, { name: 'Critics (5 × 5,000)', v: 25000, text: '25,000' }, { name: 'Publishers (0.1 × 200,000)', v: 20000, text: '20,000' }] }],
    texts: [{ id: 'x', x: 40, y: 365, t: 'The novelist isn’t on this chart. One post of hers is 9,000,000.', size: 'md' }],
  },
  pull: {
    caption: 'Pull: nothing happens when a post is written. Each open feed asks about every author the reader follows.',
    nodes: [{ id: 'r', kind: 'user', x: 90, y: 230, name: 'A reader', sub: 'opens the feed' }, { id: 's', kind: 'server', x: 310, y: 230, name: 'Feed server', sub: 'sorts the answers' }, ...['Author 1', 'Author 2', 'Author 3', 'Author 43'].map((name, i) => ({ id: 'p' + i, kind: 'db' as const, x: 610, y: 62 + i * 112, name }))],
    links: [{ from: 'r', to: 's', flow: 0.8, label: '1 feed' }, ...[0, 1, 2, 3].map(i => ({ from: 's', to: 'p' + i, flow: 0.8, label: i === 1 ? '43 lookups' : undefined }))],
  },
  push: {
    caption: 'Push: the work is done once, when the post is written. Opening a feed is then a single lookup.',
    nodes: [{ id: 'a', kind: 'user', x: 65, y: 90, name: 'Author', sub: '40 followers' }, { id: 'p', kind: 'db', x: 65, y: 330, name: 'Posts', sub: 'the original', tone: 'ok' }, { id: 'q', kind: 'queue', x: 225, y: 90, name: 'Queue', stack: 2 }, { id: 'w', kind: 'server', x: 385, y: 90, name: 'Worker', sub: 'finds followers' }, ...[0, 1, 2].map(i => ({ id: 'f' + i, kind: 'cache' as const, x: 610, y: 62 + i * 140, name: `Feed ${[1, 2, 40][i]}`, sub: 'post IDs', tone: 'info' as const }))],
    links: [{ from: 'a', to: 'p', label: 'save', tone: 'ok', arrow: true }, { from: 'a', to: 'q', flow: 0.6 }, { from: 'q', to: 'w', flow: 0.6 }, ...[0, 1, 2].map(i => ({ from: 'w', to: 'f' + i, flow: 1, label: i === 1 ? 'ID 7204' : undefined }))],
  },
  mix: {
    caption: 'Most of the feed is ready made. Posts by the few giants are fetched and merged in at the last moment.',
    nodes: [{ id: 'm', kind: 'users', x: 70, y: 110, name: 'Members', sub: 'under 1M followers' }, { id: 'n', kind: 'user', x: 70, y: 330, name: 'The novelist', sub: 'over the limit' }, { id: 'f', kind: 'cache', x: 320, y: 110, name: 'Ready-made feed', sub: 'copied when written', tone: 'ok' }, { id: 'h', kind: 'cache', x: 320, y: 330, name: 'Her latest posts', sub: '4 copies', tone: 'info' }, { id: 's', kind: 'server', x: 510, y: 220, name: 'Merge by time' }, { id: 'r', kind: 'phone', x: 660, y: 220, name: 'Reader' }],
    links: [{ from: 'm', to: 'f', flow: 1, tone: 'ok', label: 'push' }, { from: 'n', to: 'h', flow: 0.3, tone: 'info', label: 'once' }, { from: 'f', to: 's', flow: 1, tone: 'ok' }, { from: 'h', to: 's', flow: 1, tone: 'info', label: 'pull' }, { from: 's', to: 'r', flow: 1 }],
  },
  tables: {
    caption: 'A post is stored once. Feeds hold only its ID, so an edit or a delete happens in one place.',
    tables: [
      { id: 'p', x: 30, y: 45, w: 660, title: 'posts, split across machines by author', cols: ['post ID', 'author', 'text', 'repost of', 'picture'], rows: [['7204', '88', 'I finished it on the bus', '', ''], ['7311', '12', 'Same bus?', '7204', ''], ['7312', '9', 'New chapter tonight', '', 'fog.jpg']] },
      { id: 'a', x: 30, y: 190, w: 200, title: 'followers', cols: ['author', 'reader'], rows: [['88', '12'], ['88', '40'], ['9', '12']] },
      { id: 'b', x: 260, y: 190, w: 200, title: 'following', cols: ['reader', 'author'], rows: [['12', '88'], ['12', '9'], ['40', '88']] },
      { id: 'c', x: 490, y: 190, w: 200, title: 'feed, in memory', cols: ['reader', 'post IDs'], rows: [['12', '7204, …'], ['40', '7204, …']], marks: { '0': 'info', '1': 'info' } }],
    grids: [{ id: 'g', x: 30, y: 345, cols: 3, wide: 220, size: 40, title: 'A 64-bit post ID that sorts by time', cells: [{ t: '41 bits: milliseconds', tone: 'info' }, { t: '10 bits: which machine', tone: 'ok' }, { t: '12 bits: counter', tone: 'warn' }] }],
  },
  whole: {
    h: 490,
    caption: 'A new post goes to one place and is announced once. Everything else listens and does its own work.',
    nodes: [{ id: 'g', kind: 'lb', x: 65, y: 245, name: 'Gateway' }, { id: 'p', kind: 'db', x: 215, y: 245, name: 'Posts', sub: 'saved first', tone: 'ok' }, { id: 'q', kind: 'queue', x: 375, y: 245, name: 'New posts', stack: 2, tone: 'info' }, { id: 'f', kind: 'server', x: 610, y: 60, name: 'Copy workers', sub: 'feeds' }, { id: 's', kind: 'server', x: 610, y: 180, name: 'Search', sub: 'its own index' }, { id: 'n', kind: 'server', x: 610, y: 300, name: 'Notifications', sub: 'mentions, replies' }, { id: 'm', kind: 'db', x: 610, y: 420, name: 'Counts', sub: 'what is popular' }, { id: 'c', kind: 'cloud', x: 215, y: 90, name: 'CDN', sub: 'pictures' }],
    links: [{ from: 'g', to: 'p', flow: 1, tone: 'ok' }, { from: 'p', to: 'q', flow: 1 }, { from: 'g', to: 'c', dash: true }, ...['f', 's', 'n', 'm'].map(to => ({ from: 'q', to, flow: 0.7 }))],
  },
}
