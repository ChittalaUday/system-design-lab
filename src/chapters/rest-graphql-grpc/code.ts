export const REST = `
GET /books/1001 HTTP/1.1
Host: api.inkwell.example
Accept: application/json

HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: public, max-age=60
ETag: "b1001-v7"

{ "id": 1001, "title": "The Salt Orchard", "authorId": 1,
  "price": 999, "pages": 180, "blurb": "A family of salt makers ..." }

# The method says what you want done to the address.
# POST   /orders         create one               201 Created
# PATCH  /books/1001     change part of it        200 OK
# DELETE /basket/items/3 remove it                204 No Content`
export const GQL = `
# The schema, on the server
type Query    { books(limit: Int!): [Book!]! }
type Mutation { addToBasket(bookId: ID!, copies: Int!): Basket! }
type Book {
  id: ID!
  title: String!
  price: Int! @deprecated(reason: "Use money")
  money: Money!
  author: Author!
}
type Money  { amount: Int!  currency: String! }
type Author { name: String! }
type Basket { count: Int! }

# The query, written by the app. The answer has exactly this shape.
query HomeScreen {
  books(limit: 20) {
    title
    money { amount currency }
    author { name }
  }
}`
export const PROTO = `
syntax = "proto3";
package inkwell;

service Books {
  rpc ListForWarehouse (ListRequest) returns (ListReply);
  rpc WatchStock (ListRequest) returns (stream Book);   // the server keeps sending
}
message ListRequest { uint32 limit = 1; }
message ListReply   { repeated Book books = 1; }

message Book {
  uint32 id = 1;
  string title = 2;
  uint32 price = 3;        // in pence. Old code still reads this
  string shelf = 9;
  uint32 stock = 10;
  uint32 weight = 11;
  Money money = 12;        // added later, with a number of its own
  reserved 13;             // used once. Never again
}
message Money { uint32 amount = 1; string currency = 2; }`
export const LOADER = `
import DataLoader from 'dataloader'

// Collects every id asked for in this round, then runs one query.
// Make a new one for each request, so readers never share answers.
const authorLoader = () => new DataLoader<number, Author>(async ids => {
  const { rows } = await db.query('SELECT * FROM authors WHERE id = ANY($1)', [ids])
  const byId = new Map<number, Author>(rows.map(a => [a.id, a]))
  return ids.map(id => byId.get(id) ?? new Error(\`No author \${id}\`))   // same order as asked
})

const resolvers = {
  Book: {
    // Runs once for each book. Fifty books, one query.
    author: (book: Book, _args: unknown, ctx: Context) => ctx.authors.load(book.authorId),
  },
}`
