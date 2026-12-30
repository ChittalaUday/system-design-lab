export type Question =
  | { kind: 'choice'; ask: string; options: { text: string; why: string; right?: boolean }[] }
  | { kind: 'number'; ask: string; unit: string; answer: number; within: number; right: string; wrong: string }
  | { kind: 'order'; ask: string; items: string[]; right: string; wrong: string }
