export const TS = `
import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'

// The Orders service. It only answers callers that our own authority has signed.
const files = () => ({
  key: readFileSync('/certs/orders.key'),
  cert: readFileSync('/certs/orders-fullchain.pem'),   // our certificate, then the middle one
  ca: readFileSync('/certs/inkwell-root.pem'),
})
const server = createServer({ ...files(), minVersion: 'TLSv1.3', requestCert: true, rejectUnauthorized: true }, (req, res) => {
  const caller = req.socket.getPeerCertificate().subject?.CN
  // Knowing who calls is half of it. Deciding what they may do is the other half.
  if (caller !== 'shop') { res.writeHead(403).end(); return }
  res.end(ordersAsJson())
})
server.listen(8443)

// The robot sends this after it writes new files. New connections use them at once.
process.on('SIGHUP', () => server.setSecureContext(files()))`
export const GO = `
// Ask the running server, from outside, when its certificate ends.
func daysLeft(ctx context.Context, host string) (int, error) {
	d := tls.Dialer{Config: &tls.Config{MinVersion: tls.VersionTLS12}}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(host, "443"))
	if err != nil {
		return 0, err // an expired or incomplete chain ends up here too
	}
	defer conn.Close()
	left := math.MaxInt
	for _, c := range conn.(*tls.Conn).ConnectionState().PeerCertificates {
		left = min(left, int(time.Until(c.NotAfter).Hours()/24))
	}
	return left, nil
}`
export const NGINX = `
# The public side of the shop.
server {
    listen 443 ssl;
    server_name shop.inkwell.example;

    # The full chain: our certificate first, then the middle one.
    ssl_certificate     /etc/letsencrypt/live/shop.inkwell.example/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shop.inkwell.example/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
}

# After each renewal, reload, or the old file stays in use:
#   certbot renew --deploy-hook "nginx -s reload"`
