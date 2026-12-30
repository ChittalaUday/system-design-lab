export const HEAD = `
# A picture with its own name for each version. Keep it anywhere, for a year.
GET /covers/salt-orchard.9f2c41d07a3e.jpg
Cache-Control: public, max-age=31536000, immutable

# The page that names the picture. Keep it, but check with us before each use.
GET /books/the-salt-orchard
Cache-Control: no-cache

# A picture whose name can't change. An hour in the cities, a minute on phones.
GET /covers/today.jpg
Cache-Control: public, s-maxage=3600, max-age=60

# Mara's orders. Never in a shared copy.
GET /account/orders
Cache-Control: private, no-store`
export const TS = `
import { createHash } from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { db } from './db'

const store = new S3Client({})

export async function publishCover(bookId: string, jpeg: Buffer) {
  // The name comes from the contents, so a different picture can't share it.
  const hash = createHash('sha256').update(jpeg).digest('hex').slice(0, 12)
  const key = \`covers/\${bookId}.\${hash}.jpg\`

  await store.send(new PutObjectCommand({
    Bucket: 'inkwell-covers', Key: key, Body: jpeg,
    ContentType: 'image/jpeg',
    CacheControl: 'public, max-age=31536000, immutable',
  }))
  // Upload first, then point at it. The other way round, readers ask for
  // a picture that isn't there yet.
  await db.query('UPDATE books SET cover = $1 WHERE id = $2', [key, bookId])
}`
export const SH = `
# Did a copy answer, and how old is it?
curl -sI https://img.inkwell.example/covers/today.jpg | grep -iE 'age|cache'
#   cache-control: public, s-maxage=3600, max-age=60
#   age: 1874          <- seconds since our own server confirmed it
#   x-cache: HIT       <- the name of this one differs between companies

# How long does the whole picture take from here?
curl -so /dev/null -w '%{time_total} s\\n' https://img.inkwell.example/covers/today.jpg`
