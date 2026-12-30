export const WALL = `
// eslint.config.js: one program, with borders the build can check.
export default [{
  files: ['src/checkout/**'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [{
        group: ['**/gift-wrap/*', '!**/gift-wrap/index'],
        message: 'Use the front door: gift-wrap/index.',
      }],
    }],
  },
}]`
export const CALL = `
// Gift wrap runs elsewhere. Checkout asks, waits a moment, then carries on.
export async function wrapOptions(orderId: string): Promise<Wrap[]> {
  try {
    const res = await fetch(\`\${GIFT_WRAP}/options/\${orderId}\`, {
      signal: AbortSignal.timeout(200),   // milliseconds
    })
    return res.ok ? await res.json() : []
  } catch {
    return []   // no gift wrap today, but the book is still for sale
  }
}`
export const TELL = `
// Parcels doesn't have to answer. A stopped warehouse makes parcels late, not lost.
await queue.send('orders', { id: order.id, lines: order.lines, address: order.address })`
