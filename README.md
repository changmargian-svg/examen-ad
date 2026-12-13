# Examen de Aplicaciones Distribuidas — CRUD de Países + Asterisk

Aplicación distribuida de práctica compuesta por **tres contenedores Docker** y un
**frontend que se ejecuta en el host**:

| Componente | Tecnología | Dónde se ejecuta |
|---|---|---|
| Base de datos | MySQL 8 (imagen oficial) | Contenedor `db` |
| API REST | Node.js 20 + Express + Knex + Joi | Contenedor `backend` |
| Telefonía IP | Asterisk + PJSIP | Contenedor `asterisk` |
| Interfaz web | HTML + CSS + JavaScript | Host (Live Server / `npx serve` / `python -m http.server`) |
| Softphones | MicroSIP (1001) y Zoiper/Linphone (2001) | PC y teléfono |

La aplicación permite **crear, listar, editar y eliminar países** y, de forma
independiente, **registrar dos extensiones SIP y llamar entre ellas** pasando por
el contenedor Asterisk. El puerto de MySQL **no se publica** al host: la única
puerta de entrada a los datos es la API.

---

## 1. Estructura del repositorio

```text
examen-ad/
├── compose.yaml                  # Servicios db, backend y asterisk
├── .env.example                  # Plantilla de variables (sí se versiona)
├── .env                          # Secretos reales (NO se versiona)
├── .gitignore / .dockerignore
├── backend/
│   ├── Dockerfile                # node:20-alpine + npm ci + node index.js
│   ├── index.js                  # API Express, Joi, manejo de errores y 503
│   ├── knexfile.js               # Conexión MySQL por variables de entorno
│   ├── package.json
│   └── package-lock.json
├── db/
│   ├── migrations/               # Esquema creado únicamente con Knex
│   └── seeds/                    # 12 países de ejemplo (idempotente)
├── asterisk/
│   ├── Dockerfile
│   ├── entrypoint.sh             # Genera pjsip.conf desde la plantilla + .env
│   └── conf/
│       ├── pjsip.conf.template   # Transporte, NAT, endpoints 1001 y 2001
│       ├── extensions.conf       # Plan de marcado bidireccional
│       └── rtp.conf              # Rango RTP 10000-10099
├── frontend/
│   ├── index.html
│   ├── styles.css
│   └── app.js                    # Consumo de la API y manejo de errores
└── informe/
    ├── Informe_Aplicaciones_Distribuidas.pdf
    ├── informe.html              # Fuente del PDF
    └── evidencias/               # Capturas y salidas de las pruebas
```

---

## 2. Requisitos previos

- Docker Engine 24+ y Docker Compose v2 (`docker compose version`).
- Node.js 20+ solo si se desea servir el frontend con `npx`; también sirve
  Python o la extensión Live Server de VS Code.
- PC y teléfono conectados a la **misma red Wi-Fi/LAN**.
- Softphones instalados: **MicroSIP** en el PC y **Zoiper** o **Linphone** en el
  teléfono.
- Si Docker se ejecuta dentro de una máquina virtual (por ejemplo VMware), el
  host debe reenviar los puertos UDP al invitado (ver sección 7).

---

## 3. Puesta en marcha desde cero

### 3.1 Crear el archivo de variables

```bash
cp .env.example .env
```

En Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Editar `.env` y ajustar como mínimo:

```dotenv
DB_NAME=pedidosr
DB_USER=appuser
DB_PASSWORD=UnaClaveSeguraDB
DB_ROOT_PASSWORD=OtraClaveSeguraRoot

# IP LAN del equipo donde corre Docker (la que ven el PC y el teléfono).
# Ejemplo del laboratorio: 192.168.3.7
EXTERNAL_IP=192.168.3.7

# Subred de la LAN. Ejemplo: 192.168.3.0/24
LOCAL_NET=192.168.3.0/24

SIP_PASS_1001=Clave1001
SIP_PASS_2001=Clave2001
```

> `EXTERNAL_IP` **no** es la IP interna del contenedor ni la de la VM: debe ser
> la IP del host que los softphones pueden alcanzar. Asterisk la anuncia en el
> SDP para que el audio (RTP) llegue al lugar correcto.
>
> Evitar `&`, `|` y `/` en las contraseñas SIP: la plantilla se genera con `sed`.

### 3.2 Levantar los contenedores

```bash
docker compose up --build -d
```

El arranque correcto produce esta secuencia:

1. `db` inicia MySQL 8 y crea la base `pedidosr` y el usuario de la aplicación.
2. El `healthcheck` de MySQL pasa a `healthy`.
3. `backend` arranca **solo cuando la base está sana** (`depends_on` con
   `condition: service_healthy`), ejecuta las migraciones y la semilla de Knex,
   y queda escuchando en el puerto 3000.
4. `asterisk` genera `pjsip.conf` con las variables del `.env` y arranca PJSIP.

Verificar:

```bash
docker compose ps
# examen_db        ... (healthy)
# examen_backend   ... (healthy)   0.0.0.0:3000->3000/tcp
# examen_asterisk  ... (healthy)   0.0.0.0:5060->5060/udp, 10000-10099->10000-10099/udp
```

```bash
docker compose logs backend --tail 30
# [api] MySQL disponible (intento 1)
# [api] Migraciones OK (lote 1): ...
# [seed] La tabla pais ya tiene 12 registros; no se sobrescribe
```

Probar la API:

```bash
curl http://localhost:3000/api
curl http://localhost:3000/api/salud
curl http://localhost:3000/api/pais
```

### 3.3 Servir el frontend en el host

El frontend **no está en Docker**. Desde la carpeta `frontend/`:

```bash
# Opción A: Python
python -m http.server 5500

# Opción B: Node
npx serve -l 5500

# Opción C: extensión Live Server de VS Code (puerto 5500)
```

Abrir <http://localhost:5500>. La URL de la API por defecto es
`http://localhost:3000/api`; si el backend está en otra máquina, cambiarla en el
campo superior y pulsar **Probar conexión**.

---

## 4. Base de datos

- Motor: **MySQL 8.0** (imagen oficial `mysql:8.0`).
- Base: `pedidosr`.
- Esquema: **solo** mediante migraciones de Knex (`db/migrations`).
- Datos iniciales: **12 países** mediante semilla de Knex (`db/seeds`).
- Persistencia: volumen nombrado `examen_mysql_data` montado en
  `/var/lib/mysql`. Los datos sobreviven a `docker compose down` y
  `docker compose up`.
- El puerto **3306 no se publica**; solo es accesible desde la red interna de
  Docker.
- La semilla es **idempotente**: solo inserta cuando la tabla `pais` está vacía,
  de modo que no sobrescribe ediciones del usuario al reiniciar.

Comandos útiles:

```bash
# Ver migraciones aplicadas
docker compose exec backend npx knex migrate:list --knexfile knexfile.js

# Consultar datos sin exponer 3306
docker compose exec db sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SELECT id,nombre,capital FROM pais;"'

# Reiniciar la base borrando TODO (¡destructivo!)
docker compose down -v
docker compose up --build -d
```

---

## 5. API REST

Base: `http://localhost:3000/api`

| Método | Ruta | Descripción | Códigos esperados |
|---|---|---|---|
| GET | `/api` | Información del servicio | 200 |
| GET | `/api/salud` | Estado de la API y de MySQL | 200 / 503 |
| GET | `/api/pais` | Lista todos los países | 200 / 503 |
| GET | `/api/pais/:id` | Obtiene un país | 200 / 404 / 503 |
| POST | `/api/pais` | Crea un país | 201 / 400 / 409 / 503 |
| PUT | `/api/pais/:id` | Actualiza un país | 200 / 400 / 404 / 409 / 503 |
| DELETE | `/api/pais/:id` | Elimina un país | 200 / 404 / 503 |

Campos validados con **Joi** (todos obligatorios al crear):

| Campo | Regla |
|---|---|
| `nombre` | texto, 2–100 caracteres, único |
| `continente` | texto, 3–50 caracteres |
| `capital` | texto, 2–100 caracteres |
| `poblacion` | entero entre 0 y 2 147 483 647 |

Ejemplos:

```bash
# Crear
curl -X POST http://localhost:3000/api/pais \
  -H "Content-Type: application/json" \
  -d '{"nombre":"Ecuador","continente":"América","capital":"Quito","poblacion":18001000}'

# Actualizar
curl -X PUT http://localhost:3000/api/pais/1 \
  -H "Content-Type: application/json" \
  -d '{"capital":"Quito"}'

# Eliminar
curl -X DELETE http://localhost:3000/api/pais/1
```

Error de validación (HTTP 400):

```json
{
  "error": "Datos inválidos",
  "detalle": [
    { "campo": "nombre", "mensaje": "\"nombre\" debe tener al menos 2 caracteres" },
    { "campo": "poblacion", "mensaje": "\"población\" no puede ser negativo" }
  ]
}
```

Cuando MySQL no responde, la API **no se cae**: devuelve HTTP 503 con un mensaje
claro y se recupera automáticamente al volver la base.

```json
{
  "error": "Base de datos no disponible",
  "detalle": "La operación no se pudo completar. Intente nuevamente en unos segundos."
}
```

---

## 6. Asterisk y telefonía IP

### 6.1 Extensiones y puertos

| Extensión | Softphone | Contraseña (ejemplo) |
|---|---|---|
| 1001 | MicroSIP en el PC | `Clave1001` |
| 2001 | Zoiper / Linphone en el teléfono | `Clave2001` |

| Puerto | Protocolo | Uso |
|---|---|---|
| 5060 | UDP | Señalización SIP (registro e invitaciones) |
| 10000–10099 | UDP | Audio RTP |
| 3000 | TCP | API REST (solo backend) |
| 3306 | — | **No publicado** (solo red interna) |

### 6.2 Configuración de MicroSIP (1001)

1. **Cuenta → Añadir cuenta**.
2. Nombre de cuenta: `1001`.
3. Servidor / Dominio: `192.168.3.7` (o la IP del host; en el laboratorio con
   Docker en la VM también funciona `10.10.10.128`).
4. Usuario: `1001`. Contraseña: `Clave1001`.
5. Transporte: **UDP**. Puerto: `5060`. Sin STUN.
6. Guardar y comprobar que el estado sea **Registrado/En línea**.

### 6.3 Configuración de Zoiper o Linphone (2001)

1. Crear una cuenta SIP genérica.
2. Usuario: `2001`. Contraseña: `Clave2001`.
3. Dominio / Servidor: `192.168.3.7:5060`.
4. Transporte: **UDP**. Sin TLS, sin SRTP (el laboratorio usa RTP simple).
5. Desactivar STUN/ICE si la red es local.
6. Verificar que el teléfono esté en la **misma Wi-Fi** que el PC.
7. Permitir en el firewall del PC/Windows las conexiones UDP 5060 y
   10000–10099 (o desactivar temporalmente el firewall durante la prueba).

### 6.4 Verificar registros y llamadas

```bash
docker compose exec asterisk asterisk -rx "pjsip show endpoints"
docker compose exec asterisk asterisk -rx "pjsip show contacts"
docker compose logs -f asterisk
```

Deben aparecer ambos endpoints en estado `Avail` / `Not in use`. Luego:

- Desde **1001** marcar `2001` y responder en el teléfono.
- Desde **2001** marcar `1001` y responder en MicroSIP.
- Hablar en ambos sentidos para comprobar audio bidireccional.
- Extensiones de prueba:
  - `600`: eco (devuelve el audio recibido).
  - `601`: mensaje de bienvenida.

### 6.5 Plan de marcado

`extensions.conf` enruta las llamadas dentro del contexto `from-internal`:

```asterisk
exten => 2001,1,NoOp(Llamada desde ${CALLERID(num)} hacia el teléfono 2001)
 same => n,Dial(PJSIP/2001,30,tT)
 same => n,Playback(vm-nobodyavail)
 same => n,Hangup()
```

`direct_media=no` obliga a que el audio pase por Asterisk; `rtp_symmetric=yes`,
`force_rport=yes` y `rewrite_contact=yes` resuelven el NAT. Las direcciones
`external_media_address`, `external_signaling_address` y `media_address` se
generan desde `EXTERNAL_IP` para que el SDP anuncie la IP correcta.

---

## 7. Docker dentro de una VM (VMware/VirtualBox)

En el laboratorio, Docker corre en una VM Ubuntu (`10.10.10.128`) y los
softphones están fuera de la VM. Para que el teléfono alcance Asterisk:

1. En VMware, configurar **NAT port forwarding** del host al invitado:
   - `5060/UDP` → `10.10.10.128:5060`
   - `10000–10099/UDP` → `10.10.10.128:10000-10099`
2. Usar como servidor SIP la IP LAN del host (`192.168.3.7`), no la IP NAT de
   la VM.
3. `EXTERNAL_IP=192.168.3.7` y `LOCAL_NET=192.168.3.0/24`.
4. Si el PC usa MicroSIP contra `10.10.10.128`, también funciona porque el host
   alcanza la VM; el SDP seguirá anunciando `192.168.3.7`.

En un despliegue normal con Docker sobre el propio PC, basta con
`EXTERNAL_IP=<IP LAN del PC>` y abrir 5060/UDP y 10000–10099/UDP en el firewall.

---

## 8. Pruebas realizadas (resumen)

| Prueba | Resultado |
|---|---|
| `docker compose up --build -d` | 3 contenedores arriba; db y backend `healthy` |
| Migraciones y semilla al arrancar | 12 países insertados; reinicios no duplican |
| CRUD por API | 201, 200, 200, 404 correctos |
| Validación Joi | 400 con detalle por campo |
| Nombre duplicado | 409 con detalle |
| `docker compose stop db` | API responde 503; backend y Asterisk no se caen |
| `docker compose start db` | API se recupera sola; datos intactos |
| `docker compose down` + `up` | Datos y marcador de prueba persisten |
| Frontend | Tabla, alta, edición, borrado con confirmación y mensajes Joi |
| Frontend con DB caída | Banner visible «Base de datos no disponible» |
| Registro MicroSIP 1001 | Contacto `Avail` en `pjsip show contacts` |
| Llamada 1001 → 2001 | Establecida, audio 64000 bit/s en ambos sentidos |
| Llamada 2001 → 1001 | Establecida, audio 64000/64000 bit/s |

Las capturas y salidas completas están en `informe/evidencias/`.

---

## 9. Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| `pjsip show endpoints` muestra `Unavailable` | Softphone sin registrar | Revisar usuario/contraseña, servidor, UDP 5060 y logs de Asterisk |
| Registro correcto pero sin audio | NAT/firewall | Abrir 10000–10099/UDP, revisar `EXTERNAL_IP`, `local_net`, `media_address`; desactivar SIP ALG |
| Audio en un solo sentido | SDP con IP incorrecta | Ajustar `EXTERNAL_IP` a la IP LAN real y recrear Asterisk |
| `503 Base de datos no disponible` | MySQL detenido o credenciales malas | `docker compose ps`, `docker compose logs db backend`; revisar `.env` |
| `EAI_AGAIN db` en logs | El backend perdió la red o la DB no está en `data_net` | `docker compose down && up -d`; no cambiar nombres de servicio |
| `3306` no accesible desde el host | Es intencional | Usar la API o `docker compose exec db ...` |
| Asterisk en bucle de reinicio | `ENTRYPOINT` propio borró el `CMD` heredado | Mantener el `CMD` declarado en `asterisk/Dockerfile` |
| `Tarn: unsupported option acquireConnectionTimeout` | Opción de Knex mal ubicada | Debe ir en la raíz de `knexfile.js`, no dentro de `pool` |
| El frontend dice «sin conexión» con la API arriba | URL base incorrecta o CORS | Revisar el campo URL; la API habilita CORS |

---

## 10. Guion corto para la defensa

```bash
# 1. Arranque limpio
docker compose down
docker compose up --build -d
docker compose ps
docker compose logs backend --tail 15

# 2. CRUD y validación
curl http://localhost:3000/api/pais
curl -X POST http://localhost:3000/api/pais -H "Content-Type: application/json" \
  -d '{"nombre":"Prueba","continente":"Test","capital":"Ciudad","poblacion":1}'
curl -X POST http://localhost:3000/api/pais -H "Content-Type: application/json" \
  -d '{"nombre":"A","continente":"X","capital":"B","poblacion":-5}'

# 3. Persistencia
# crear un país en la UI, luego:
docker compose down
docker compose up -d
# comprobar que el país sigue en la tabla

# 4. Tolerancia a fallos
docker compose stop db
curl -i http://localhost:3000/api/pais      # 503, sin caída del backend
docker compose start db
curl http://localhost:3000/api/pais          # 200 de nuevo

# 5. Telefonía
docker compose exec asterisk asterisk -rx "pjsip show endpoints"
docker compose exec asterisk asterisk -rx "pjsip show contacts"
# llamar 1001 <-> 2001 y verificar audio
```

Puntos que se deben poder explicar: por qué `DB_HOST=db`, por qué la DB no
publica 3306, qué hace `depends_on: service_healthy`, cómo funcionan las
migraciones/semillas, qué es `direct_media=no`, para qué sirven
`external_media_address` y `local_net`, y por qué el frontend no está en Docker.

---

## 11. Referencias

- Docker Docs — Compose file, healthcheck y depends_on:
  <https://docs.docker.com/compose/>
- MySQL 8.0 Docker Official Image:
  <https://hub.docker.com/_/mysql>
- Knex.js — Migrations and Seeds:
  <https://knexjs.org/guide/migrations.html>
- Joi — Schema validation:
  <https://joi.dev/api/>
- Asterisk — PJSIP configuration:
  <https://docs.asterisk.org/Configuration/Channel-Drivers/SIP/Configuring-res_pjsip/>
- RFC 3261 — SIP: Session Initiation Protocol.
- RFC 3550 — RTP: A Transport Protocol for Real-Time Applications.
- MicroSIP: <https://www.microsip.org/>
- Zoiper: <https://www.zoiper.com/>
