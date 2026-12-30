export const TS = `
// One call from the phone. The gateway collects, shapes and gives up in good time.
app.get('/home', async (req, res) => {
  const reader = await whoIs(req)                          // checked once, at the door
  if (!reader) return res.status(401).end()
  if (!limiter.allow(reader.app)) return res.status(429).set('Retry-After', '1').end()

  const get = (url: string, ms = 350) =>
    fetch(url, {
      signal: AbortSignal.timeout(ms),                     // never wait for ever
      headers: { 'x-reader': reader.id, 'x-request-id': req.id },
    }).then(r => (r.ok ? r.json() : Promise.reject(new Error(\`\${url}: \${r.status}\`))))

  const [basket, books, stars] = await Promise.allSettled([  // side by side
    get('http://basket/mine'),
    get('http://catalogue/for-you'),
    get('http://reviews/summary'),
  ])
  if (books.status === 'rejected') return res.status(502).end()   // no point without books

  res.json({
    books: books.value.map(b => ({ id: b.id, title: b.title, price: b.price })),  // what the phone shows
    basketCount: basket.status === 'fulfilled' ? basket.value.items.length : null,
    stars: stars.status === 'fulfilled' ? stars.value : null,      // a gap, not an error
  })
})`
export const NGINX = `
# The plain jobs of a gateway, with no code: routing, limits and time limits.
limit_req_zone $http_x_api_key zone=partners:10m rate=500r/s;

upstream catalogue { server catalogue-1:8080; server catalogue-2:8080; }
upstream reviews   { server reviews-1:8080; }

server {
  listen 443 ssl;
  ssl_certificate     /etc/tls/inkwell.crt;
  ssl_certificate_key /etc/tls/inkwell.key;

  location /partners/v1/books {
    limit_req zone=partners burst=100 nodelay;
    limit_req_status 429;
    proxy_pass http://catalogue;
  }
  location /reviews/ {
    proxy_connect_timeout 100ms;
    proxy_read_timeout 350ms;
    proxy_pass http://reviews;
  }
}`
