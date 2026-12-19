FROM node:22-alpine AS import
WORKDIR /app
COPY scripts ./scripts
RUN node --max-old-space-size=1024 scripts/import-data.mjs
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=import /app/data ./data
COPY public ./public
COPY server.mjs tracking.mjs package.json ./
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
