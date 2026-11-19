# ── build stage ──
# Context is the repo root (docker-compose.yml sets context: .) so the real
# workspace lockfile is used. VITE_API_URL is intentionally not set: in the
# compose network nginx proxies /api and /uploads to the backend, so the
# browser only ever talks to one origin.
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --workspace frontend

COPY frontend/tsconfig*.json ./frontend/
COPY frontend/vite.config.ts ./frontend/
COPY frontend/tailwind.config.* ./frontend/
COPY frontend/postcss.config.* ./frontend/
COPY frontend/index.html ./frontend/
COPY frontend/public ./frontend/public
COPY frontend/src ./frontend/src

WORKDIR /app/frontend
RUN npm run build

# ── runtime stage ──
FROM nginx:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
