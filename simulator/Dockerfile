FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN install -d -o node -g node /app/data

USER node
CMD ["node", "src/main.js"]
