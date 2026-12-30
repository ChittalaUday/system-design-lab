export const K6 = `
import http from 'k6/http'

// Requests start on a schedule, whether or not the shop keeps up.
const shape = (stages, startRate = 200) => ({
  executor: 'ramping-arrival-rate', startRate, timeUnit: '1s',
  preAllocatedVUs: 500, maxVUs: 5000, stages,
})
const TESTS = {
  load: shape([{ target: 600, duration: '12m' }, { target: 600, duration: '48m' }]),
  spike: shape([{ target: 200, duration: '10m' }, { target: 600, duration: '1s' }, { target: 600, duration: '20m' }]),
  breakpoint: shape([{ target: 2000, duration: '3h' }]),
}

export const options = {
  scenarios: { test: TESTS[__ENV.TEST || 'load'] },
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: __ENV.TEST === 'breakpoint' }],
    http_req_duration: ['p(99)<500'],
  },
}
export default () => { http.get('https://staging.inkwell.example/books/' + Math.ceil(Math.random() * 2e6)) }`
export const PY = `
from statistics import linear_regression   # Python 3.10+

def days_until_full(samples: list[tuple[float, float]], limit_mb: float) -> float:
    """samples: (hours since start, memory in MB), taken all through a soak."""
    end = samples[-1][0]
    later = [s for s in samples if s[0] >= end / 2]      # skip the warm-up
    hours, memory = zip(*later)
    slope = linear_regression(hours, memory).slope       # MB per hour
    if slope <= 0:
        return float("inf")
    return (limit_mb - memory[-1]) / slope / 24

def test_memory_stays_level(soak_samples):
    assert days_until_full(soak_samples, limit_mb=3000) > 14`
