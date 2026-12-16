# syntax=docker/dockerfile:1

# Mengonfigurasi stage instalasi dependensi Node.js berbasis Alpine
FROM node:26-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
# Menggunakan Buildx cache mount untuk mempercepat instalasi dependensi npm
RUN --mount=type=cache,target=/root/.npm npm ci

# Mengonfigurasi stage build aplikasi Next.js mode standalone
FROM node:26-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Memastikan direktori public tersedia sebelum menyalin aset statis ke stage runner
RUN mkdir -p public
ENV NEXT_TELEMETRY_DISABLED=1
# Membatasi jumlah worker build menjadi 1 dan mengatur alokasi memori heap Node.js pada tahap kompilasi
ENV NEXT_BUILD_WORKERS=1
ENV NODE_OPTIONS="--max-old-space-size=1536"
# Menggunakan Buildx cache mount untuk menyimpan cache kompilasi Next.js antar build
RUN --mount=type=cache,target=/app/.next/cache npm run build

# Mengonfigurasi stage runtime produksi AGY Visual Office dengan user non-root UID/GID default 1000 agar selaras dengan izin baca host
FROM node:26-alpine AS runner
WORKDIR /app

# Memasang tini untuk menangani proses PID 1 dan meneruskan sinyal terminasi serta memasang git untuk membaca status repositori workspace secara read-only
RUN apk add --no-cache tini git

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=8888

# Mendefinisikan argumen build untuk UID dan GID user runtime non-root
ARG APP_UID=1000
ARG APP_GID=1000

# Membuat grup nodejs dan user non-root nextjs sesuai APP_UID dan APP_GID serta menangani bentrokan UID/GID bawaan image
RUN set -eux; \
    EXISTING_USER="$(getent passwd "${APP_UID}" | cut -d: -f1 || true)"; \
    if [ -n "${EXISTING_USER}" ] && [ "${EXISTING_USER}" != "nextjs" ]; then \
      deluser "${EXISTING_USER}"; \
    fi; \
    EXISTING_GROUP="$(getent group "${APP_GID}" | cut -d: -f1 || true)"; \
    if [ -n "${EXISTING_GROUP}" ] && [ "${EXISTING_GROUP}" != "nodejs" ]; then \
      for GRP_USER in $(awk -F: -v gid="${APP_GID}" '$4 == gid {print $1}' /etc/passwd); do \
        deluser "${GRP_USER}"; \
      done; \
      if getent group "${APP_GID}" >/dev/null 2>&1; then \
        delgroup "${EXISTING_GROUP}"; \
      fi; \
    fi; \
    if ! getent group nodejs >/dev/null 2>&1; then \
      addgroup -g "${APP_GID}" -S nodejs; \
    fi; \
    if ! getent passwd nextjs >/dev/null 2>&1; then \
      adduser -S -u "${APP_UID}" -G nodejs nextjs; \
    fi

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 8888

# Memeriksa kesehatan endpoint ringan /api/health pada port 8888 secara berkala
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8888/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Menggunakan tini sebagai entrypoint PID 1 dan menjalankan server Next.js standalone dalam exec form
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server.js"]
