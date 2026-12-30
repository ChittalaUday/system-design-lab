export const SH = `
#!/usr/bin/env bash
# Runs every third day on a spare machine. Any failure stops it and pages someone.
set -euo pipefail

newest=$(aws s3 ls s3://inkwell-backups/orders/ | sort | tail -n 1 | awk '{print $4}')
aws s3 cp "s3://inkwell-backups/orders/$newest" /tmp/orders.dump

createdb drill
trap 'dropdb --if-exists drill' EXIT
pg_restore --exit-on-error --no-owner --dbname=drill /tmp/orders.dump

# It loaded. Is there anything in it, and how old is the newest order?
minutes=$(psql -At -d drill -c "
  select coalesce(round(extract(epoch from now() - max(placed_at)) / 60), 999999)
  from orders")
echo "Newest order in the backup is $minutes minutes old"
(( minutes <= 180 ))`
export const CONF = `
# postgresql.conf on the main database: save every finished piece of the write-ahead log.
archive_mode = on
archive_command = 'aws s3 cp %p s3://inkwell-backups/wal/%f'
archive_timeout = 300    # hand over a piece at least every 5 minutes

# On the machine being rebuilt: load a base backup, create a file named
# recovery.signal, and replay the log up to the moment before the mistake.
restore_command = 'aws s3 cp s3://inkwell-backups/wal/%f %p'
recovery_target_time = '2026-11-06 09:14:00+00'`
