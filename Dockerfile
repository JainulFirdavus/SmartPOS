# One image runs every microservice and the web app (npm start). Scale later by running the same image
# with a single workspace command per container, e.g. `npm start -w @rp/orders`.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages ./packages
COPY services ./services
COPY apps ./apps
COPY scripts ./scripts
RUN npm ci --include=dev && npm run build:web
EXPOSE 3100 8080
CMD ["sh", "-c", "npx tsx scripts/setup.ts && npm start"]
