# stage 1: build
FROM node:latest AS build
WORKDIR /usr/app/node-express-server
COPY node-express-server/package*.json ./
RUN npm ci
COPY node-express-server/tsconfig.json node-express-server/build.sh ./
COPY node-express-server/src ./src
COPY node-express-server/otel ./otel
RUN npm run build

# stage 2: production
FROM node:latest
WORKDIR /usr/app

ENV NODE_ENV=production
ENV OTEL_SERVICE_NAME=node-express-server

COPY node-express-server/package*.json ./
RUN npm ci --omit=dev
COPY --from=build /usr/app/node-express-server/dist ./dist
CMD ["npm", "run", "start"]
