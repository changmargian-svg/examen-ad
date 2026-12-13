'use strict';

const express = require('express');
const cors = require('cors');
const Joi = require('joi');
const knex = require('knex');
const os = require('os');

const knexConfig = require('./knexfile');
const { version } = require('./package.json');

const app = express();
const db = knex(knexConfig);

// ---------------------------------------------------------------------------
// Middlewares generales
// ---------------------------------------------------------------------------
app.disable('x-powered-by');
app.use(cors()); // Habilita CORS para el frontend que corre en el host
app.use(express.json({ limit: '100kb' }));

// ---------------------------------------------------------------------------
// Esquemas de validación (Joi)
// ---------------------------------------------------------------------------
const mensajes = {
  'string.base': '{#label} debe ser texto',
  'string.empty': '{#label} no puede estar vacío',
  'string.min': '{#label} debe tener al menos {#limit} caracteres',
  'string.max': '{#label} no debe superar {#limit} caracteres',
  'any.required': '{#label} es obligatorio',
  'number.base': '{#label} debe ser un número',
  'number.integer': '{#label} debe ser un número entero',
  'number.min': '{#label} no puede ser negativo',
  'number.max': '{#label} supera el valor permitido'
};

const paisSchema = Joi.object({
  nombre: Joi.string().trim().min(2).max(100).required().label('nombre'),
  continente: Joi.string().trim().min(3).max(50).required().label('continente'),
  capital: Joi.string().trim().min(2).max(100).required().label('capital'),
  poblacion: Joi.number().integer().min(0).max(2147483647).required().label('población')
}).messages(mensajes);

const paisUpdateSchema = paisSchema
  .fork(['nombre', 'continente', 'capital', 'poblacion'], (esquema) => esquema.optional())
  .min(1)
  .messages({ 'object.min': 'Debe enviar al menos un campo para actualizar' });

const idSchema = Joi.number().integer().positive().required().label('id');

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const CODIGOS_BD_CAIDA = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENOTFOUND',
  'EPIPE',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_SEQUENCE_TIMEOUT',
  'ER_CON_COUNT_ERROR',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ER_NO_SUCH_TABLE',
  'EAI_AGAIN',
  'ENETUNREACH',
  'POOL_CLOSED'
]);

/** Devuelve true cuando el error implica que MySQL no está disponible. */
function esErrorBD(error) {
  if (!error) return false;
  if (CODIGOS_BD_CAIDA.has(error.code)) return true;
  return /connect|connection|pool|socket|mysql|database/i.test(
    `${error.code || ''} ${error.message || ''}`
  );
}

function validarId(valor) {
  const { error, value } = idSchema.validate(valor);
  if (error) {
    const err = new Error('Identificador inválido');
    err.status = 400;
    err.detalle = [{ campo: 'id', mensaje: error.message }];
    throw err;
  }
  return value;
}

function validarCuerpo(esquema, cuerpo) {
  const { error, value } = esquema.validate(cuerpo, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
    errors: { label: 'plain' }
  });

  if (error) {
    const err = new Error('Datos inválidos');
    err.status = 400;
    err.detalle = error.details.map((detalle) => ({
      campo: detalle.path.join('.') || 'cuerpo',
      mensaje: detalle.message
    }));
    throw err;
  }

  return value;
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

/** GET /api -> información general del servicio */
app.get('/api', (req, res) => {
  res.json({
    servicio: 'API de Países',
    version,
    descripcion: 'CRUD de países para el examen de Aplicaciones Distribuidas',
    endpoints: {
      'GET /api': 'Información del servicio',
      'GET /api/salud': 'Estado del servicio y de la base de datos',
      'GET /api/pais': 'Lista todos los países',
      'GET /api/pais/:id': 'Obtiene un país por id',
      'POST /api/pais': 'Crea un país',
      'PUT /api/pais/:id': 'Actualiza un país',
      'DELETE /api/pais/:id': 'Elimina un país'
    }
  });
});

/** GET /api/salud -> 200 si la base responde, 503 si está caída */
app.get(
  '/api/salud',
  asyncHandler(async (req, res) => {
    try {
      const [filas] = await db.raw('SELECT VERSION() AS version');
      res.json({
        ok: true,
        servicio: 'API de Países',
        version,
        contenedor: os.hostname(),
        db_host: knexConfig.connection.host,
        db_nombre: knexConfig.connection.database,
        db_version: filas[0].version,
        hora: new Date().toISOString()
      });
    } catch (error) {
      console.error('[salud] MySQL no disponible:', error.code || error.message);
      res.status(503).json({
        ok: false,
        error: 'Base de datos no disponible',
        detalle: 'La operación no se pudo completar. Intente nuevamente en unos segundos.',
        hora: new Date().toISOString()
      });
    }
  })
);

/** GET /api/pais */
app.get(
  '/api/pais',
  asyncHandler(async (req, res) => {
    const filas = await db('pais').select('*').orderBy('id', 'asc');
    res.json(filas);
  })
);

/** GET /api/pais/:id */
app.get(
  '/api/pais/:id',
  asyncHandler(async (req, res) => {
    const id = validarId(req.params.id);
    const fila = await db('pais').where({ id }).first();

    if (!fila) {
      return res.status(404).json({ error: 'País no encontrado' });
    }
    res.json(fila);
  })
);

/** POST /api/pais */
app.post(
  '/api/pais',
  asyncHandler(async (req, res) => {
    const datos = validarCuerpo(paisSchema, req.body);

    const [id] = await db('pais').insert(datos);
    const creado = await db('pais').where({ id }).first();

    res.status(201).json(creado);
  })
);

/** PUT /api/pais/:id */
app.put(
  '/api/pais/:id',
  asyncHandler(async (req, res) => {
    const id = validarId(req.params.id);
    const datos = validarCuerpo(paisUpdateSchema, req.body);

    const actualizados = await db('pais')
      .where({ id })
      .update({ ...datos, updated_at: db.fn.now() });

    if (!actualizados) {
      return res.status(404).json({ error: 'País no encontrado' });
    }

    const actualizado = await db('pais').where({ id }).first();
    res.json(actualizado);
  })
);

/** DELETE /api/pais/:id */
app.delete(
  '/api/pais/:id',
  asyncHandler(async (req, res) => {
    const id = validarId(req.params.id);
    const eliminados = await db('pais').where({ id }).del();

    if (!eliminados) {
      return res.status(404).json({ error: 'País no encontrado' });
    }

    res.json({ ok: true, eliminado: id });
  })
);

// Ruta no encontrada
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// ---------------------------------------------------------------------------
// Manejador central de errores
// ---------------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  // JSON mal formado
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido' });
  }

  // Validación Joi / id inválido
  if (error.status === 400) {
    return res.status(400).json({ error: error.message, detalle: error.detalle || [] });
  }

  // País duplicado (restricción UNIQUE sobre nombre)
  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      error: 'Ya existe un país con ese nombre',
      detalle: [{ campo: 'nombre', mensaje: 'El nombre debe ser único' }]
    });
  }

  // MySQL caído -> 503, la API sigue viva y se recupera al volver la BD
  if (esErrorBD(error)) {
    console.error('[api] Base de datos no disponible:', error.code || error.message);
    return res.status(503).json({
      error: 'Base de datos no disponible',
      detalle: 'La operación no se pudo completar. Intente nuevamente en unos segundos.'
    });
  }

  console.error('[api] Error inesperado:', error);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// ---------------------------------------------------------------------------
// Arranque: esperar MySQL, migrar, sembrar y escuchar
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT || 3000);

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function esperarMySQL(maxIntentos = 30, esperaMs = 2000) {
  for (let intento = 1; intento <= maxIntentos; intento += 1) {
    try {
      await db.raw('SELECT 1');
      console.log(`[api] MySQL disponible (intento ${intento})`);
      return;
    } catch (error) {
      console.log(
        `[api] MySQL aún no responde (${error.code || error.message}). ` +
          `Reintento ${intento}/${maxIntentos} en ${esperaMs / 1000}s...`
      );
      await dormir(esperaMs);
    }
  }
  throw new Error('No fue posible conectar con MySQL');
}

async function iniciar() {
  await esperarMySQL();

  const [lote, migraciones] = await db.migrate.latest();
  console.log(
    `[api] Migraciones OK (lote ${lote}): ${
      migraciones.length ? migraciones.join(', ') : 'ninguna pendiente'
    }`
  );

  const [semillas] = await db.seed.run();
  console.log(
    `[api] Semillas OK: ${semillas.length ? semillas.join(', ') : 'ninguna pendiente'}`
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[api] Escuchando en http://0.0.0.0:${PORT}`);
  });
}

// La API no debe morir por errores de conexión mientras MySQL está caído
process.on('unhandledRejection', (motivo) => {
  console.error('[api] Promesa no manejada:', motivo && (motivo.code || motivo.message || motivo));
});
process.on('uncaughtException', (error) => {
  console.error('[api] Excepción no capturada:', error.code || error.message || error);
});

async function apagar(senal) {
  console.log(`[api] Recibida ${senal}; cerrando...`);
  await db.destroy().catch(() => {});
  process.exit(0);
}

process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));

iniciar().catch((error) => {
  console.error('[api] FATAL al iniciar:', error.code || error.message);
  process.exit(1);
});
