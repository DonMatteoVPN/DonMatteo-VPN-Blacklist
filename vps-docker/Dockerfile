FROM node:24-alpine

WORKDIR /app

# Copy all static portal assets & seed data from repository root (build context = ..)
COPY site ./site
COPY assets ./assets
COPY extension/version.json ./extension/version.json
COPY data ./repo-seed/data
COPY evidence ./repo-seed/evidence
COPY feeds ./repo-seed/feeds
COPY blacklist.txt ./repo-seed/blacklist.txt
COPY vps-docker/package.json vps-docker/server.mjs ./
COPY vps-docker/lib ./lib

RUN mkdir -p /app/storage/evidence /app/storage/feeds && \
    addgroup -S app && adduser -S app -G app && \
    chown -R app:app /app/storage

USER app

ENV NODE_ENV=production
ENV PORT=3080
ENV STORAGE_DIR=/app/storage
EXPOSE 3080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3080/health || exit 1

CMD ["node", "server.mjs"]
