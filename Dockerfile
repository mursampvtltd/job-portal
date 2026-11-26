# Optional: run the worker (or a local copy of the portal) in a container.
#   docker build -t job-portal .
#   docker run --rm --env-file .env.local job-portal discover
#   docker run --rm --env-file .env.local job-portal verify
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENTRYPOINT ["npx", "tsx", "worker/cli.ts"]
CMD ["all"]
