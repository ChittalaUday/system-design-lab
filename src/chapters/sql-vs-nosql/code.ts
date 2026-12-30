export const SQL = `
-- PostgreSQL. The rule lives in the table, and both changes happen or neither does.
CREATE TABLE stock (book_id int PRIMARY KEY, copies int NOT NULL CHECK (copies >= 0));

BEGIN;
UPDATE stock SET copies = copies - 1 WHERE book_id = 12;   -- fails if none are left
INSERT INTO orders (reader_id, book_id) VALUES (7, 12);
COMMIT;

-- A question nobody planned for.
SELECT p.name, sum(o.paid) FROM orders o
JOIN books b ON b.id = o.book_id
JOIN publishers p ON p.id = b.publisher_id
GROUP BY p.name;`
export const TS = `
// DynamoDB, AWS SDK v3. One key, one write: this is what it's best at.
await db.send(new PutCommand({ TableName: 'clicks', Item: { page, at, reader } }))

// Two records that must agree need a transaction, and a condition to hold the rule.
await db.send(new TransactWriteCommand({
  TransactItems: [
    { Update: {
        TableName: 'stock', Key: { book: 12 },
        UpdateExpression: 'SET copies = copies - :one',
        ConditionExpression: 'copies >= :one',
        ExpressionAttributeValues: { ':one': 1 } } },
    { Put: { TableName: 'orders', Item: { id: orderId, reader: 7, book: 12 } } },
  ],
}))
// "Sales by publisher"? There's no join. Fetch the orders and add them up here.`
