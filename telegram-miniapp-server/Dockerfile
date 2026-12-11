FROM node:24-alpine

WORKDIR /app
COPY package.json server.mjs ./

RUN addgroup -S app && adduser -S app -G app
USER app

EXPOSE 3080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3080/health || exit 1

CMD ["node", "server.mjs"]
