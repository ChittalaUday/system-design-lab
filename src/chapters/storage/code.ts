export const PY = `
# One RAID 5 row on four disks: three blocks of data and their check.
from functools import reduce

def xor(*blocks: bytes) -> bytes:
    return bytes(reduce(lambda a, b: a ^ b, column) for column in zip(*blocks))

a, b, c = b"FOG ", b"TO L", b"EEDS"
p = xor(a, b, c)

assert xor(a, c, p) == b            # disk 2 died; the others know what it held

# A small write needs the old data and the old check: two reads, two writes.
new_b = b"TO Y"
p = xor(p, b, new_b)
assert p == xor(a, new_b, c)`
export const TS = `
import { open, readFile } from 'node:fs/promises'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'

// Block or file storage: change 8 KB in the middle and leave the rest alone.
export async function writePage(path: string, page: number, data: Buffer) {
  const file = await open(path, 'r+')
  try {
    await file.write(data, 0, 8192, page * 8192)
    await file.sync()                              // on the disk, not only in memory
  } finally {
    await file.close()
  }
}

// Object storage: a key and a whole object. To change it, send it all again.
export async function saveCover(isbn: string, path: string) {
  await new S3Client({}).send(new PutObjectCommand({
    Bucket: 'inkwell-covers', Key: isbn + '.jpg',
    Body: await readFile(path), ContentType: 'image/jpeg',
  }))
}`
export const SH = `
# Linux software RAID 6 on eight disks, then a volume carved out of it.
mdadm --create /dev/md0 --level=6 --raid-devices=8 /dev/sd[b-i]

pvcreate /dev/md0                    # hand the array to the volume manager
vgcreate warehouse /dev/md0
lvcreate --size 10T --name papers warehouse
mkfs.ext4 /dev/warehouse/papers      # only now does it hold files

cat /proc/mdstat                     # is it healthy, and how far is the rebuild?`
