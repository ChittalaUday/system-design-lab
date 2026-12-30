export const PY = `
import numpy as np

# Tests at both ends, repeated: servers, and requests a second.
n = np.array([1, 1, 8, 8, 16, 16])
x = np.array([1255, 1233, 7981, 8359, 10873, 10988])

# n / x = a + b(n - 1) + c n(n - 1), so ordinary least squares will do.
# Weighting by x / n makes every test count by its relative error.
terms = np.column_stack([np.ones(len(n)), n - 1, n * (n - 1)])
w = x / n
a, b, c = np.linalg.lstsq(terms * w[:, None], (n / x) * w, rcond=None)[0]
alone, sigma, kappa = 1 / a, b / a, c / a

def predict(n):
    return alone * n / (1 + sigma * (n - 1) + kappa * n * (n - 1))

print(f"one server alone: {alone:.0f}/s")
print(f"tops out near {np.sqrt((1 - sigma) / kappa):.0f} servers")
print(f"32 servers: {predict(32):.0f}/s")   # do not buy them`
export const TS = `
/** Little's law: things inside = arrivals per second × seconds each one stays. */
const inside = (perSecond: number, seconds: number) => perSecond * seconds

inside(8_000, 0.010)   // 80 requests, so at least 80 workers
inside(8_000, 0.250)   // 2,000, when the database has a bad day

/** Amdahl: with a share s that can't be spread out, n machines are this many times faster. */
const amdahl = (n: number, s: number) => n / (1 + s * (n - 1))

amdahl(16, 0.05)       // 9.1
amdahl(1_000_000, 0.05) // 20, and never more

/** Universal Scalability Law: k is the cost of every pair staying in agreement. */
const usl = (n: number, s: number, k: number) => n / (1 + s * (n - 1) + k * n * (n - 1))`
