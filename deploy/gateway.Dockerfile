# Phase-2 Wisp gateway (context: repo root)
# Base pinned by digest; apk upgrade picks up Alpine security fixes newer than it.
FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5
RUN apk upgrade --no-cache
WORKDIR /app/phase2
COPY phase2/package.json phase2/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && rm -rf node_modules/unkernel/dist /root/.npm
COPY phase2/gateway ./gateway
USER node
EXPOSE 8090
CMD ["node", "gateway/server.mjs"]
