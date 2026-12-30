export const TS = `
import { createRemoteJWKSet, jwtVerify } from 'jose'

const issuer = 'https://login.inkwell.example', audience = 'refunds'
const keys = createRemoteJWKSet(new URL(issuer + '/jwks'))
const EVENT = 'http://schemas.openid.net/event/backchannel-logout'

// The login service calls this the moment a sign-in ends.
app.post('/backchannel-logout', express.urlencoded({ extended: false }), async (req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    // Signature, issuer, audience and expiry. Anyone can send us a request.
    const { payload } = await jwtVerify(req.body.logout_token, keys, { issuer, audience })
    const events = payload.events as Record<string, unknown> | undefined
    if (!events?.[EVENT] || payload.nonce || !(payload.sid || payload.sub)) throw new Error('not a logout')
    if (payload.sid) await sessions.endBySid(String(payload.sid))
    else await sessions.endAllFor(String(payload.sub))
    res.sendStatus(200)
  } catch {
    res.sendStatus(400)
  }
})`
export const SAML = `
<!-- What a SAML login service sends to a tool, cut down to the parts that matter. -->
<saml:Assertion ID="_a75f" IssueInstant="2026-11-06T09:00:00Z" Version="2.0">
  <saml:Issuer>https://login.inkwell.example</saml:Issuer>
  <ds:Signature>...</ds:Signature>
  <saml:Subject>
    <saml:NameID>priya@inkwell.example</saml:NameID>
  </saml:Subject>
  <saml:Conditions NotBefore="2026-11-06T08:59:30Z" NotOnOrAfter="2026-11-06T09:05:00Z">
    <saml:AudienceRestriction>
      <saml:Audience>https://refunds.inkwell.example</saml:Audience>
    </saml:AudienceRestriction>
  </saml:Conditions>
</saml:Assertion>`
export const SCIM = `
PATCH /scim/v2/Users/2819c223 HTTP/1.1
Host: refunds.inkwell.example
Authorization: Bearer ...
Content-Type: application/scim+json

{
  "schemas": ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
  "Operations": [{ "op": "replace", "path": "active", "value": false }]
}`
