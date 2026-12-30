export const LUA = `
-- bucket.lua: one token bucket, checked and updated in one step.
-- KEYS[1] = the caller. ARGV = tokens earned a second, bucket size.
local rate, size = tonumber(ARGV[1]), tonumber(ARGV[2])
local time = redis.call('TIME')                    -- one clock for every gate
local now = tonumber(time[1]) + tonumber(time[2]) / 1000000

local saved = redis.call('HMGET', KEYS[1], 'tokens', 'at')
local tokens = tonumber(saved[1]) or size
local at = tonumber(saved[2]) or now
tokens = math.min(size, tokens + (now - at) * rate)

local allowed = tokens >= 1
if allowed then tokens = tokens - 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'at', now)
redis.call('EXPIRE', KEYS[1], math.ceil(size / rate) + 1)

if allowed then return { 1, 0 } end
return { 0, math.ceil((1 - tokens) / rate) }       -- seconds to wait`
export const TS = `
// In each gate. Count by account when there is one, by address when not.
app.use(async (req, res, next) => {
  const who = req.account?.id ?? req.ip
  try {
    const [allowed, wait] = await redis.eval(script, {
      keys: ['limit:' + who],
      arguments: ['16', '20'],               // 80 per 5 seconds, 20 at once
    }) as [number, number]
    if (allowed) return next()
    res.set('Retry-After', String(wait)).status(429).send('Too many requests')
  } catch (err) {
    log.error({ err }, 'limiter unavailable')
    next()                                   // a broken limiter mustn't close the shop
  }
})`
export const NGINX = `
# A leaky bucket in front of one slow page: 16 a second, 20 may queue.
limit_req_zone $binary_remote_addr zone=reports:10m rate=16r/s;

server {
    location /reports/ {
        limit_req zone=reports burst=20;     # add "nodelay" to let the burst straight in
        limit_req_status 429;
        proxy_pass http://shop;
    }
}`
