export const TF = `
# The database's firewall. It names one source: the logic tier.
resource "aws_vpc_security_group_ingress_rule" "db_from_logic" {
  security_group_id            = aws_security_group.database.id
  referenced_security_group_id = aws_security_group.logic.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
# No rule mentions the page machines, so their connections are refused.`
export const SQL = `
-- The logic tier signs in as "shop". It can do its job and nothing else.
CREATE ROLE shop LOGIN;                       -- password set separately, never in code
GRANT SELECT ON books, customers TO shop;
GRANT SELECT, INSERT, UPDATE ON orders TO shop;
-- No DELETE, no DROP, no access to staff tables.
-- The page machines have no role at all.`
export const TS = `
// A page asks the logic tier for an answer. It has no idea there is a database.
export async function accountPage(session: string): Promise<string> {
  const res = await fetch('http://logic.internal/orders/mine', {
    headers: { Authorization: 'Bearer ' + session },
    signal: AbortSignal.timeout(2000),
  })
  if (!res.ok) return render('try-again')
  return render('account', { orders: await res.json() })
}`
