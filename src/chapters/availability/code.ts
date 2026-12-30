export const PY = `
from math import prod

def series(*parts):            # all of them are needed
    return prod(parts)

def parallel(*parts):          # any one will do, if failures are unrelated
    return 1 - prod(1 - a for a in parts)

def from_failures(mtbf_hours, mttr_hours):
    return mtbf_hours / (mtbf_hours + mttr_hours)

part = from_failures(3996, 4)                       # 0.999
closed = lambda a: (1 - a) * 365.25 * 24            # hours a year

print(closed(series(*[part] * 6)))                  # 52.4 hours
print(closed(series(*[parallel(part, part)] * 6)))  # 0.05 hours, on paper`
export const TS = `
const series = (...parts: number[]) => parts.reduce((a, p) => a * p, 1)
const parallel = (...parts: number[]) => 1 - parts.reduce((a, p) => a * (1 - p), 1)
const fromFailures = (mtbf: number, mttr: number) => mtbf / (mtbf + mttr)

// Paper sums assume unrelated failures. So measure as well.
interface Outage { start: Date; end: Date }        // must not overlap
function measured(from: Date, to: Date, outages: Outage[]): number {
  const closed = outages.reduce((ms, o) => ms + (+o.end - +o.start), 0)
  return 1 - closed / (+to - +from)
}`
