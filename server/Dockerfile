FROM node:22-alpine AS builder
WORKDIR /app

COPY shared ./shared
COPY server/package*.json ./server/

WORKDIR /app/server
RUN npm ci

COPY server ./
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app/server
ENV NODE_ENV=production
ENV PORT=2567

COPY --from=builder /app/server/package*.json ./
COPY --from=builder /app/server/node_modules ./node_modules
COPY --from=builder /app/server/dist ./dist

EXPOSE 2567
CMD ["npm", "run", "start"]
