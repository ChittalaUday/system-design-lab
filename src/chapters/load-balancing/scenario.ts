import { DEFAULTS, type Case, type Graph } from '../../simulation/traffic.ts'

/** Users → load balancer → n servers. Three servers can finish about 600 requests a second. */
export const fleet = (n: number, o: { healthChecks?: boolean; algorithm?: string; down?: number } = {}): Graph => ({
  nodes: [
    { id: 'c', kind: 'client', name: 'Users', cfg: { ...DEFAULTS.client } },
    { id: 'lb', kind: 'lb', name: 'Load balancer', cfg: { ...DEFAULTS.lb, healthChecks: !!o.healthChecks, algorithm: o.algorithm ?? 'round-robin' } },
    ...Array.from({ length: n }, (_, i) => ({ id: 's' + (i + 1), kind: 'server' as const, name: 'Server ' + 'ABCDEFGH'[i], cfg: { ...DEFAULTS.server }, ...(o.down === i + 1 ? { fault: 'down' as const } : {}) })),
  ],
  edges: [
    { id: 'c-lb', from: 'c', to: 'lb', latencyMs: 2, weight: 1 },
    ...Array.from({ length: n }, (_, i) => ({ id: `lb-s${i + 1}`, from: 'lb', to: 's' + (i + 1), latencyMs: 1, weight: 1 })),
  ],
})
export const LB_BUDGET = 270
export const LB_CASES: Case[] = [
  { id: 'steady', name: 'Steady traffic, 450/s', until: 14, measureFrom: 3, maxP99: 250, maxErr: 1 },
  { id: 'crash', name: 'A server crashes', fault: 'down', at: 4, until: 20, measureFrom: 9, maxP99: 250, maxErr: 1 },
  { id: 'slow', name: 'A server turns 8× slower', fault: 'slow', at: 4, until: 20, measureFrom: 9, maxP99: 600, maxErr: 1 },
  { id: 'errors', name: 'A server returns errors instantly', fault: 'errors', at: 4, until: 20, measureFrom: 9, maxP99: 250, maxErr: 1 },
]
