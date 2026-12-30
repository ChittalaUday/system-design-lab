export const TS = `
type Server = { name: string; weight: number; inProgress: number; healthy: boolean }

let turn = 0
const inTurn = (servers: Server[]) => servers[turn++ % servers.length]

// Weight lets a bigger machine carry more before it counts as "busy".
const leastBusy = (servers: Server[]) =>
  servers.reduce((a, b) =>
    b.inProgress / b.weight < a.inProgress / a.weight ? b : a)

export function choose(servers: Server[]) {
  const up = servers.filter(s => s.healthy)
  if (up.length === 0) throw new Error('No healthy server')
  return leastBusy(up)
}`
export const PY = `
from dataclasses import dataclass
from itertools import count

@dataclass
class Server:
    name: str
    weight: int = 1
    in_progress: int = 0
    healthy: bool = True

_turn = count()

def in_turn(servers):
    return servers[next(_turn) % len(servers)]

def least_busy(servers):
    return min(servers, key=lambda s: s.in_progress / s.weight)

def choose(servers):
    up = [s for s in servers if s.healthy]
    if not up:
        raise RuntimeError("No healthy server")
    return least_busy(up)`
export const NGINX = `
upstream app {
    least_conn;
    server 10.0.0.1:8080 max_fails=2 fail_timeout=10s;
    server 10.0.0.2:8080 max_fails=2 fail_timeout=10s;
    server 10.0.0.3:8080 max_fails=2 fail_timeout=10s;
    server 10.0.0.4:8080 weight=2;   # a bigger machine
}

server {
    listen 80;
    location / {
        proxy_pass http://app;
        proxy_connect_timeout 1s;
        proxy_next_upstream error timeout;
    }
}`
