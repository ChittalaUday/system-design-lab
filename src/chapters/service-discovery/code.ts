export const TS = `
// In every server: report while alive, and say goodbye before stopping.
const me = { service: 'stock', address: '10.0.1.17:8080' }
const report = () => fetch(registry + '/alive', { method: 'PUT', body: JSON.stringify(me) }).catch(() => {})
report()
const timer = setInterval(report, 3000)

process.on('SIGTERM', async () => {
  clearInterval(timer)
  await fetch(registry + '/alive', { method: 'DELETE', body: JSON.stringify(me) }).catch(() => {})
  await sleep(8000)                 // callers fetch the list every 4 s
  server.close()                    // finish the calls in hand, then exit
})

// In every caller: a failed fetch or an empty answer never replaces a good list.
let list: string[] = []
setInterval(async () => {
  try {
    const next = await (await fetch(registry + '/stock')).json()
    if (next.length) list = next
  } catch { /* keep the old one */ }
}, 4000)`
export const YAML = `
# Kubernetes does the registering. Other programs call http://stock
apiVersion: v1
kind: Service
metadata: { name: stock }
spec:
  selector: { app: stock }          # every ready pod with this label
  ports: [{ port: 80, targetPort: 8080 }]
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: stock }
spec:
  replicas: 6
  selector: { matchLabels: { app: stock } }
  template:
    metadata: { labels: { app: stock } }
    spec:
      terminationGracePeriodSeconds: 30
      containers:
        - name: stock
          image: inkwell/stock:42
          readinessProbe:            # not ready means off the list
            httpGet: { path: /healthz, port: 8080 }
            periodSeconds: 3
            failureThreshold: 2
          lifecycle:                 # keep answering while the news spreads
            preStop: { exec: { command: ['sleep', '8'] } }`
export const DNS = `
; SRV records: a name that answers with a host and a port.
;                        TTL  class type priority weight port target
_stock._tcp.inkwell.test. 5   IN    SRV  10       50     8080 s17.inkwell.test.
_stock._tcp.inkwell.test. 5   IN    SRV  10       50     8080 s18.inkwell.test.
_stock._tcp.inkwell.test. 5   IN    SRV  20       0      8080 spare.inkwell.test.`
