export const BEFORE = `
// Apache Camel. Three jobs in one route, and only the last two are the bus's business.
from("jms:queue:orders.raw")
  .unmarshal().json(JsonLibrary.Jackson, Order.class)
  .process(e -> {
    Order o = e.getMessage().getBody(Order.class);
    if (o.giftWrap() && o.total() < 30) o.add("Gift wrap", 2.50);   // the shop's rule
    if (o.isTrade()) o.discount(o.lines() > 10 ? 0.35 : 0.25);      // the partners' rule
  })
  .bean(Addresses.class, "toStandard")                              // shared format
  .choice()                                                         // routing
    .when(simple("\${body.country} == 'NL'")).to("jms:queue:rotterdam")
    .otherwise().to("jms:queue:leeds");`
export const AFTER = `
// The bus today: translate, route, nothing else.
from("jms:queue:orders")
  .unmarshal().json(JsonLibrary.Jackson, Order.class)
  .bean(Addresses.class, "toStandard")
  .choice()
    .when(simple("\${body.country} == 'NL'")).to("jms:queue:rotterdam")
    .otherwise().to("jms:queue:leeds");`
export const SHOP = `
// The gift-wrap rule, in the shop's own program, with the shop's own tests.
export function withGiftWrap(order: Order): Order {
  if (!order.giftWrap || order.total >= 30) return order
  return { ...order, lines: [...order.lines, { name: 'Gift wrap', pounds: 2.5 }] }
}

// The message says what was decided. Nobody downstream has to work it out again.
await bus.send('orders', withGiftWrap(order))`
