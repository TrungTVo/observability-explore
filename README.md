# Observability and Monitoring

## Setup
```bash
docker compose up -d
```

Open the local services:

- Grafana: http://localhost:3001 (default login: `admin` / `admin`)
- Prometheus: http://localhost:9090
- Node/Express server: http://localhost:3000

Grafana is provisioned with Prometheus as its default data source and includes the
**Observability Explore / Node Express Overview** dashboard.

## Generate demo traffic
```bash
cd node-express-server
npm run generate:traffic
```

Or send with these params:
```bash
REQUESTS=1000 CONCURRENCY=10 DELAY_MS=250 npm run generate:traffic
```