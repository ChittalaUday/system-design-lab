export const NGINX = `
# Reverse proxy: stands in front of the shop.
upstream shop {
    server 10.0.1.11:8000;
    server 10.0.1.12:8000;
    keepalive 32;                      # reuse connections to the shop
}
server {
    listen 443 ssl;                    # encryption ends here
    server_name inkwell.example;
    ssl_certificate     /etc/ssl/inkwell.pem;
    ssl_certificate_key /etc/ssl/inkwell.key;

    gzip on;                           # HTML is always included
    gzip_types text/css application/javascript;
    send_timeout 30s;                  # a reader who takes nothing for 30 s

    location / {
        proxy_pass http://shop;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;  # replaces any the reader sent
        proxy_buffers 40 8k;           # up to 320 KB per page
    }
    location /live/ {
        proxy_pass http://shop;
        proxy_buffering off;           # a stream has to pass straight through
    }
}`
export const GO = `
// Go's standard library has a reverse proxy. It copies a little at a time and
// keeps no whole pages, so a slow reader still slows the connection to the shop.
func main() {
	shop, err := url.Parse("http://10.0.1.11:8000")
	if err != nil {
		log.Fatal(err)
	}
	proxy := &httputil.ReverseProxy{
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(shop)
			r.SetXForwarded() // tells the shop who really asked
		},
	}
	log.Fatal(http.ListenAndServeTLS(":443", "inkwell.pem", "inkwell.key", proxy))
}`
export const SQUID = `
# Forward proxy: stands in front of the office. First matching rule wins.
http_port 3128

acl office  src 10.0.1.0/26
acl blocked dstdomain .casino.example

http_access deny  blocked
http_access allow office
http_access deny  all              # never relay for strangers`
