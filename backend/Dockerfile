# ── build stage ──
# Context is the repo root (docker-compose.yml sets context: .) so the real
# workspace lockfile is available — installs are reproducible.
FROM node:20-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl

# Root manifest + lockfile + both workspace manifests (npm needs all of them
# to resolve the workspace graph; only the backend deps get installed).
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --workspace backend

# Backend sources
COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/prisma backend/prisma
COPY backend/src backend/src
COPY backend/assets backend/assets

WORKDIR /app/backend
RUN npx prisma generate && npm run build

# ── runtime stage ──
FROM node:20-alpine
WORKDIR /app/backend
ENV NODE_ENV=production
RUN apk add --no-cache openssl

# Fresh, reproducible install (dev deps included — prisma CLI runs migrations on boot)
COPY package.json package-lock.json /app/
COPY backend/package.json /app/backend/
COPY frontend/package.json /app/frontend/
WORKDIR /app
RUN npm ci --workspace backend

# The prisma client is generated in the build stage; the fresh runtime install
# doesn't include it, so copy it (incl. the musl query engine) across.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma

WORKDIR /app/backend
COPY --from=build /app/backend/dist ./dist
COPY --from=build /app/backend/prisma ./prisma
COPY --from=build /app/backend/assets ./assets

# uploads (company logo, signatures, expense bills) live on a mounted volume
VOLUME ["/app/uploads"]
EXPOSE 4000

# Apply migrations on boot, then start the API.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
