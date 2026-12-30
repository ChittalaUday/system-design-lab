export const DOCKER = `
# Dockerfile: the recipe for an image. Same files on the laptop and in Rotterdam.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# Start again from a clean base, and take only what the shop needs to run.
FROM node:24-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/server.js"]`
export const RUN = `
# At most half a core and 512 MB. The files are read-only, and nothing
# inside may gain more rights than it started with.
docker run --detach --name shop \\
  --cpus 0.5 --memory 512m --pids-limit 200 \\
  --read-only --tmpfs /tmp \\
  --cap-drop ALL --security-opt no-new-privileges \\
  --publish 8080:3000 \\
  registry.example.com/shop:2026-11-06`
export const K8S = `
apiVersion: apps/v1
kind: Deployment
metadata: { name: shop }
spec:
  replicas: 7
  selector: { matchLabels: { app: shop } }
  template:
    metadata: { labels: { app: shop } }
    spec:
      containers:
        - name: shop
          image: registry.example.com/shop:2026-11-06
          resources:
            requests: { cpu: 500m, memory: 512Mi }   # used to choose a host
            limits: { memory: 512Mi }                # above this, it's stopped`
