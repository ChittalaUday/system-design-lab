export const TS = `
type Answer = 'sold' | 'none left' | 'try again later'

// Rotterdam sells a copy that Leeds has to agree to.
async function sellViaLeeds(book: string, orderId: string): Promise<Answer> {
  try {
    const res = await fetch('https://leeds.internal/stock/' + book + '/sell', {
      method: 'POST',
      headers: { 'Idempotency-Key': orderId },   // safe to ask twice
      signal: AbortSignal.timeout(3000),         // this line decides what counts as a cut
    })
    if (res.status === 409) return 'none left'
    if (!res.ok) return 'try again later'
    return 'sold'
  } catch {
    // Silence. Leeds may have sold it, or may never have heard us.
    // Refuse now and ask again later. Never guess "sold".
    return 'try again later'
  }
}`
export const SQL = `
-- Each site has its own copies set aside, in its own database.
CREATE TABLE allotment (
  book text PRIMARY KEY,
  left_here int NOT NULL CHECK (left_here >= 0)
);

-- A sale touches only this site, so it works during a cut.
UPDATE allotment
   SET left_here = left_here - 1
 WHERE book = 'fog' AND left_here > 0
RETURNING left_here;
-- No row came back? This site has none. Ask the other one, if it answers.`
export const PY = `
# Everyone answered during the cut. Now join the two histories.
leeds = {"o-71": "fog", "o-72": "fog"}        # orders taken in Leeds
rotterdam = {"o-72": "fog", "o-90": "fog"}    # o-72 had arrived before the cut

orders = leeds | rotterdam                     # a union keeps every order once
stock = 2

oversold = max(0, len(orders) - stock)
print(sorted(orders), "apologies:", oversold)  # 3 orders, 1 apology`
