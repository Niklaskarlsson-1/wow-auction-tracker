# Builds the client and runs the server, which also serves the React app.
FROM node:22-alpine

# Prisma needs OpenSSL.
RUN apk add --no-cache openssl

WORKDIR /app

# Install dependencies first so Docker can reuse the layer when only code changes.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY server/prisma/schema.prisma server/prisma/
COPY client/package.json client/
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# Apply new migrations and seed demo history (skipped with real Blizzard keys) before starting.
CMD ["sh", "-c", "npm run db:migrate -w server && npm run db:seed -w server && npm start"]
