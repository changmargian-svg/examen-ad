FROM node:20-alpine

# Directorio de trabajo dentro del contenedor
WORKDIR /app

# Las dependencias se instalan con npm ci a partir del lockfile
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

# Código de la API y migraciones/semillas de la base de datos
COPY backend/ ./
COPY db/ ./db/

EXPOSE 3000

# Arranque en primer plano (sin nodemon)
CMD ["node", "index.js"]
