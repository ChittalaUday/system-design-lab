export const SH = `
# Each line needs every layer below it. Start in the middle.
nc -vz -w 5 inkwell.example 443              # layers 1 to 4: does the port answer?

# Silent? Look below.
traceroute inkwell.example                   # layer 3: how far do packets get?
ping -c 3 192.168.1.1                        # layers 1 to 3: our own router

# Open? Look above.
openssl s_client -connect inkwell.example:443 \\
  -servername inkwell.example </dev/null | openssl x509 -noout -enddate
dig +short inkwell.example                   # is this the address we expect?
curl -sS -o /dev/null -w '%{http_code}\\n' https://inkwell.example/`
export const PY = `
import socket, ssl, http.client

def highest_working_layer(host: str) -> str:
    try:
        addr = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)[0][4]
    except socket.gaierror:
        return "the name doesn't resolve: check DNS"
    try:
        raw = socket.create_connection(addr[:2], timeout=5)
    except OSError as e:
        return f"no connection ({e}): layer 4 or below"
    try:
        tls = ssl.create_default_context().wrap_socket(raw, server_hostname=host)
    except (ssl.SSLError, OSError) as e:
        return f"connected, but no encryption ({e}): layer 6"
    tls.close()
    page = http.client.HTTPSConnection(host, timeout=10)
    page.request("GET", "/")
    code = page.getresponse().status
    return "the page loads" if code < 400 else f"error {code}: layer 7"`
