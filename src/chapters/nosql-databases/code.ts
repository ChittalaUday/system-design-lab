export const TS = `
// Key-value, with node-redis: the store never looks inside the basket.
await redis.set('basket:7', JSON.stringify(basket), { EX: 60 * 60 * 24 * 30 })
const saved = await redis.get('basket:7')

// Document, with the MongoDB driver: it can index a field inside.
await books.insertOne({ _id: 31, title: 'Nine Small Rivers', maps: { count: 9, foldOut: true } })
await books.createIndex({ 'maps.count': 1 })
const withMaps = await books.find({ 'maps.count': { $gte: 1 } }).limit(20).toArray()`
export const CQL = `
-- Wide column (Cassandra). Grouped by reader and month, newest first.
CREATE TABLE reading_history (
  reader_id int,
  month     text,
  at        timeuuid,
  what      text,
  PRIMARY KEY ((reader_id, month), at)
) WITH CLUSTERING ORDER BY (at DESC);

SELECT at, what FROM reading_history
WHERE reader_id = 7 AND month = '2026-05'
LIMIT 50;    -- one group, first 50 rows`
export const CYPHER = `
// Graph (Neo4j). Readers who bought this book: what else did they buy?
MATCH (:Book {id: 31})<-[:BOUGHT]-(r:Reader)-[:BOUGHT]->(other:Book)
WHERE other.id <> 31
RETURN other.title AS title, count(DISTINCT r) AS readers
ORDER BY readers DESC
LIMIT 5`
