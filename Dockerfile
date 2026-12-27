FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json  ./
RUN npm ci
COPY tsconfig.json ./
COPY /src  /app/src
RUN npm run build


FROM node:22-alpine AS runtime
WORKDIR /app
COPY package*.json  ./
RUN npm ci --omit=dev
COPY tsconfig.json ./
COPY --from=builder /app/dist /app/dist
COPY --from=builder /app/src/swagger/master_swagger.json /app/dist/swagger/master_swagger.json
COPY --from=builder /app/src/important_assest /app/dist/important_assest
EXPOSE 5001
USER  node
CMD [ "node","dist/server.js" ]