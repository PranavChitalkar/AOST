FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/validation/package.json packages/validation/
COPY apps/api/package.json apps/api/
COPY prisma ./prisma/

RUN npm install --workspace=@ai-os/shared-types --workspace=@ai-os/validation --workspace=@ai-os/api --include-workspace-root

COPY packages ./packages
COPY apps/api ./apps/api

RUN npx prisma generate --schema=prisma/schema.prisma
RUN npm run build --workspace=@ai-os/shared-types
RUN npm run build --workspace=@ai-os/validation
RUN npm run build --workspace=@ai-os/api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist

EXPOSE 4000

CMD ["sh", "-c", "npx prisma migrate deploy --schema=prisma/schema.prisma && node apps/api/dist/main.js"]
