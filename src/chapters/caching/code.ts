export const TS = `
const inFlight = new Map<string, Promise<string>>()

export async function getPrice(id: string): Promise<string> {
  const hit = await redis.get('price:' + id)
  if (hit !== null) return hit
  // Someone is already fetching this one. Share their answer.
  const running = inFlight.get(id)
  if (running) return running
  const work = db.price(id).then(async price => {
    const ttl = 60 * (0.8 + Math.random() * 0.4)   // don't let entries expire together
    await redis.set('price:' + id, price, 'EX', Math.round(ttl))
    return price
  }).finally(() => inFlight.delete(id))
  inFlight.set(id, work)
  return work
}`
export const PY = `
import asyncio, random

in_flight: dict[str, asyncio.Task] = {}

async def get_price(id: str) -> str:
    hit = await redis.get(f"price:{id}")
    if hit is not None:
        return hit
    if id not in in_flight:                      # nobody is fetching it yet
        task = asyncio.create_task(load(id))
        in_flight[id] = task
        task.add_done_callback(lambda _: in_flight.pop(id, None))
    return await in_flight[id]                   # everyone shares one answer

async def load(id: str) -> str:
    price = await db.price(id)
    await redis.set(f"price:{id}", price, ex=round(60 * random.uniform(0.8, 1.2)))
    return price`
export const GO = `
// golang.org/x/sync/singleflight does the sharing for you.
var group singleflight.Group

func GetPrice(ctx context.Context, id string) (string, error) {
	if hit, err := rdb.Get(ctx, "price:"+id).Result(); err == nil {
		return hit, nil
	}
	v, err, _ := group.Do(id, func() (any, error) {
		price, err := db.Price(ctx, id)
		if err != nil {
			return "", err
		}
		ttl := time.Duration(48+rand.IntN(24)) * time.Second
		return price, rdb.Set(ctx, "price:"+id, price, ttl).Err()
	})
	if err != nil {
		return "", err
	}
	return v.(string), nil
}`
