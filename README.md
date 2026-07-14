# Observability and Monitoring

## Setup
```bash
docker compose up -d
```

## Generate demo traffic
```bash
cd node-express-server
npm run generate:traffic
```

Or send with these params:
```bash
REQUESTS=1000 CONCURRENCY=10 DELAY_MS=250 npm run generate:traffic
```