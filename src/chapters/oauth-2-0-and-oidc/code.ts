export const TS = `
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

// 1. Before sending the reader to Inkwell: two fresh random values, kept in this session.
export function start(session: Session): string {
  session.verifier = randomBytes(32).toString('base64url')
  session.state = randomBytes(16).toString('base64url')
  const url = new URL('https://login.inkwell.example/authorize')
  url.search = new URLSearchParams({
    response_type: 'code', client_id: 'tracker', redirect_uri: 'https://tracker.example/back',
    scope: 'openid shelf.write', state: session.state,
    code_challenge: createHash('sha256').update(session.verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString()
  return url.href
}

// 2. When the reader comes back.
export async function finish(session: Session, reply: URL) {
  const got = Buffer.from(reply.searchParams.get('state') ?? ''), want = Buffer.from(session.state)
  if (got.length !== want.length || !timingSafeEqual(got, want)) throw new Error('not our sign-in')
  const res = await fetch('https://login.inkwell.example/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: 'tracker', redirect_uri: 'https://tracker.example/back',
      code: reply.searchParams.get('code') ?? '', code_verifier: session.verifier,
    }),
  })
  if (!res.ok) throw new Error('Inkwell refused the code')
  return res.json()   // access_token, refresh_token, id_token, expires_in
}`
export const HTTP = `
GET /authorize?response_type=code
    &client_id=tracker
    &redirect_uri=https%3A%2F%2Ftracker.example%2Fback
    &scope=openid%20shelf.write
    &state=Yx3kQ0...
    &code_challenge=E9Melhoa...
    &code_challenge_method=S256 HTTP/1.1
Host: login.inkwell.example

HTTP/1.1 302 Found
Location: https://tracker.example/back?code=SplxlOBe...&state=Yx3kQ0...

POST /token HTTP/1.1
Host: login.inkwell.example
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&client_id=tracker&code=SplxlOBe...
&redirect_uri=https%3A%2F%2Ftracker.example%2Fback&code_verifier=dBjftJeZ...`
export const PY = `
# The login server's side of the exchange. Every check here closes one door.
import base64, hashlib, hmac, time

def redeem(form: dict[str, str]) -> Code:
    code = codes.pop(form["code"], None)              # a code works once
    if code is None or code.expires < time.time():
        raise Refused("invalid_grant")
    if form["client_id"] != code.client_id or form["redirect_uri"] != code.redirect_uri:
        raise Refused("invalid_grant")
    digest = hashlib.sha256(form["code_verifier"].encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
    if not hmac.compare_digest(challenge, code.challenge):
        raise Refused("invalid_grant")
    return code                                       # now issue the tokens`
