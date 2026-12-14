FROM node:22-slim
WORKDIR /app/whatsapp-web
COPY compartido /app/compartido
COPY whatsapp-web/package*.json ./
RUN npm ci --omit=dev
COPY whatsapp-web/src ./src
VOLUME /app/whatsapp-web/sesiones
CMD ["node", "src/index.js"]
