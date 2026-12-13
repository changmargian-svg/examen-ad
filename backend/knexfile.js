'use strict';

const path = require('path');

/**
 * Configuración de Knex.
 * Todos los datos sensibles llegan por variables de entorno definidas en
 * compose.yaml (que a su vez las toma del archivo .env).
 */
module.exports = {
  client: 'mysql2',
  connection: {
    host: process.env.DB_HOST || 'db',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'appuser',
    password: process.env.DB_PASSWORD || 'apppass',
    database: process.env.DB_NAME || 'pedidosr',
    charset: 'utf8mb4',
    timezone: 'Z',
    // MySQL 8 usa caching_sha2_password; sin TLS hay que permitir la clave pública
    allowPublicKeyRetrieval: true
  },
  pool: {
    min: 0,
    max: 10
  },
  // Si MySQL no responde, la petición falla rápido y la API devuelve 503
  acquireConnectionTimeout: 5000,
  migrations: {
    directory: path.join(__dirname, 'db', 'migrations'),
    tableName: 'knex_migrations'
  },
  seeds: {
    directory: path.join(__dirname, 'db', 'seeds')
  }
};
