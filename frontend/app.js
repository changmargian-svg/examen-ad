'use strict';

/* ==========================================================================
   Frontend del CRUD de países (se ejecuta en el host, no en Docker).
   Consume la API publicada en http://<host>:3000/api
   ========================================================================== */

const API_POR_DEFECTO = 'http://localhost:3000/api';
const CLAVE_API = 'examen-ad.apiBase';
const TIEMPO_ESPERA_MS = 9000;

const $ = (selector) => document.querySelector(selector);

const apiInput = $('#apiBase');
const btnProbar = $('#btnProbar');
const configMsg = $('#configMsg');
const estado = $('#estado');
const estadoTexto = $('#estadoTexto');

const banner = $('#banner');
const bannerTitulo = $('#bannerTitulo');
const bannerTexto = $('#bannerTexto');
const bannerDetalle = $('#bannerDetalle');
const bannerCerrar = $('#bannerCerrar');

const formPais = $('#formPais');
const formTitulo = $('#formTitulo');
const formModo = $('#formModo');
const btnGuardar = $('#btnGuardar');
const btnCancelar = $('#btnCancelar');

const cuerpoTabla = $('#cuerpoTabla');
const contador = $('#contador');
const sinDatos = $('#sinDatos');
const cargando = $('#cargando');
const btnRecargar = $('#btnRecargar');
const horaActual = $('#horaActual');

let apiBase = (localStorage.getItem(CLAVE_API) || API_POR_DEFECTO).replace(/\/+$/, '');
let editandoId = null;
let temporizadorBanner = null;
let ultimoErrorConexion = null;

/* ------------------------------ Utilidades ------------------------------- */

function construirUrl(ruta) {
  return `${apiBase}${ruta}`;
}

async function peticion(ruta, opciones = {}) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_ESPERA_MS);

  try {
    const respuesta = await fetch(construirUrl(ruta), {
      ...opciones,
      signal: controlador.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(opciones.headers || {})
      }
    });

    const texto = await respuesta.text();
    let datos = null;

    if (texto) {
      try {
        datos = JSON.parse(texto);
      } catch {
        datos = { error: texto };
      }
    }

    if (!respuesta.ok) {
      const error = new Error((datos && datos.error) || `Error HTTP ${respuesta.status}`);
      error.status = respuesta.status;
      error.detalle = datos && Array.isArray(datos.detalle) ? datos.detalle : [];
      error.detalleTexto = datos && typeof datos.detalle === 'string' ? datos.detalle : '';
      throw error;
    }

    return datos;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('La API tardó demasiado en responder (tiempo de espera agotado).');
    }
    if (error instanceof TypeError) {
      throw new Error(
        `No se pudo conectar con el backend en ${apiBase}. ` +
          'Verifique que los contenedores estén en ejecución y que la URL sea correcta.'
      );
    }
    throw error;
  } finally {
    clearTimeout(temporizador);
  }
}

function actualizarEstado(tipo, texto) {
  estado.classList.remove('estado-ok', 'estado-error', 'estado-espera');
  estado.classList.add(tipo === 'ok' ? 'estado-ok' : tipo === 'error' ? 'estado-error' : 'estado-espera');
  estadoTexto.textContent = texto;
}

function mostrarBanner(tipo, titulo, texto, detalles = []) {
  clearTimeout(temporizadorBanner);

  bannerTitulo.textContent = titulo;
  bannerTexto.textContent = texto || '';
  bannerDetalle.innerHTML = '';

  const lista = Array.isArray(detalles) ? detalles : [];
  lista.forEach((detalle) => {
    if (!detalle) return;
    const item = document.createElement('li');
    item.textContent =
      typeof detalle === 'string'
        ? detalle
        : `${detalle.campo || 'campo'}: ${detalle.mensaje || detalle}`;
    bannerDetalle.appendChild(item);
  });

  banner.classList.toggle('ok', tipo === 'ok');
  banner.classList.remove('oculto');

  if (tipo === 'ok') {
    temporizadorBanner = setTimeout(ocultarBanner, 4500);
  }
}

function ocultarBanner() {
  clearTimeout(temporizadorBanner);
  banner.classList.add('oculto');
}

function limpiarErroresCampos() {
  formPais.querySelectorAll('.error-campo').forEach((elemento) => {
    elemento.textContent = '';
  });
  formPais.querySelectorAll('input').forEach((elemento) => {
    elemento.classList.remove('invalido');
  });
}

function marcarErroresCampos(detalles) {
  limpiarErroresCampos();
  let primero = null;

  (detalles || []).forEach((detalle) => {
    if (!detalle || !detalle.campo) return;
    const campo = formPais.querySelector(`[name="${detalle.campo}"]`);
    const mensaje = formPais.querySelector(`[data-error="${detalle.campo}"]`);

    if (campo) {
      campo.classList.add('invalido');
      if (!primero) primero = campo;
    }
    if (mensaje) mensaje.textContent = detalle.mensaje;
  });

  if (primero) primero.focus();
}

function formatearPoblacion(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero.toLocaleString('es-EC') : '—';
}

/* ------------------------------- Conexión -------------------------------- */

async function probarConexion(mostrarResultado = true) {
  try {
    const salud = await peticion('/salud');
    ultimoErrorConexion = null;
    actualizarEstado('ok', 'API en línea');
    configMsg.textContent = `Conectado a la base "${salud.db_nombre}" · MySQL ${salud.db_version}`;

    if (mostrarResultado) {
      mostrarBanner(
        'ok',
        'Conexión correcta',
        `La API respondió desde el contenedor "${salud.contenedor}" usando la base de datos "${salud.db_nombre}".`
      );
    }
    return true;
  } catch (error) {
    ultimoErrorConexion = error;
    actualizarEstado('error', 'API sin conexión');
    configMsg.textContent = error.message;

    if (mostrarResultado) {
      mostrarBanner('error', 'No se pudo conectar con la API', error.message, error.detalle);
    }
    return false;
  }
}

/* -------------------------------- Listado -------------------------------- */

function crearCelda(texto, clase) {
  const td = document.createElement('td');
  td.textContent = texto;
  if (clase) td.className = clase;
  return td;
}

function renderizarTabla(paises) {
  cuerpoTabla.innerHTML = '';
  contador.textContent = String(paises.length);
  sinDatos.classList.toggle('oculto', paises.length > 0);

  paises.forEach((pais) => {
    const fila = document.createElement('tr');

    fila.appendChild(crearCelda(pais.id, 'celda-id'));
    fila.appendChild(crearCelda(pais.nombre, 'celda-pais'));
    fila.appendChild(crearCelda(pais.continente));
    fila.appendChild(crearCelda(pais.capital));

    const poblacion = crearCelda(formatearPoblacion(pais.poblacion), 'num');
    fila.appendChild(poblacion);

    const acciones = document.createElement('td');
    acciones.className = 'acciones-col';

    const contenedorAcciones = document.createElement('div');
    contenedorAcciones.className = 'acciones-tabla';

    const btnEditar = document.createElement('button');
    btnEditar.type = 'button';
    btnEditar.className = 'boton editar-suave pequeño';
    btnEditar.textContent = 'Editar';
    btnEditar.addEventListener('click', () => seleccionarParaEditar(pais));

    const btnEliminar = document.createElement('button');
    btnEliminar.type = 'button';
    btnEliminar.className = 'boton peligro-suave pequeño';
    btnEliminar.textContent = 'Eliminar';
    btnEliminar.addEventListener('click', () => eliminarPais(pais));

    contenedorAcciones.append(btnEditar, btnEliminar);
    acciones.appendChild(contenedorAcciones);
    fila.appendChild(acciones);

    cuerpoTabla.appendChild(fila);
  });
}

async function cargarPaises({ silencioso = false } = {}) {
  cargando.classList.remove('oculto');

  try {
    const datos = await peticion('/pais');
    const paises = Array.isArray(datos) ? datos : [];
    renderizarTabla(paises);
    sinDatos.classList.add('oculto');
    return true;
  } catch (error) {
    actualizarEstado('error', 'API sin conexión');
    if (!silencioso) {
      mostrarBanner('error', 'No se pudo cargar el listado de países', error.message, error.detalle);
    }
    return false;
  } finally {
    cargando.classList.add('oculto');
  }
}

/* ------------------------------- Formulario ------------------------------ */

function seleccionarParaEditar(pais) {
  editandoId = pais.id;
  limpiarErroresCampos();
  ocultarBanner();

  formPais.nombre.value = pais.nombre || '';
  formPais.continente.value = pais.continente || '';
  formPais.capital.value = pais.capital || '';
  formPais.poblacion.value = pais.poblacion ?? '';

  formTitulo.textContent = 'Editar país';
  formModo.classList.remove('oculto');
  btnGuardar.textContent = 'Guardar cambios';
  btnCancelar.classList.remove('oculto');

  formPais.scrollIntoView({ behavior: 'smooth', block: 'center' });
  formPais.nombre.focus();
}

function limpiarFormulario() {
  editandoId = null;
  formPais.reset();
  limpiarErroresCampos();

  formTitulo.textContent = 'Nuevo país';
  formModo.classList.add('oculto');
  btnGuardar.textContent = 'Crear país';
  btnCancelar.classList.add('oculto');
}

formPais.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  limpiarErroresCampos();

  const datos = {
    nombre: formPais.nombre.value.trim(),
    continente: formPais.continente.value.trim(),
    capital: formPais.capital.value.trim(),
    poblacion: formPais.poblacion.value
  };

  btnGuardar.disabled = true;
  btnGuardar.textContent = editandoId ? 'Guardando…' : 'Creando…';

  try {
    if (editandoId) {
      const actualizado = await peticion(`/pais/${editandoId}`, {
        method: 'PUT',
        body: JSON.stringify(datos)
      });
      mostrarBanner('ok', 'País actualizado', `Se guardaron los cambios de "${actualizado.nombre}".`);
    } else {
      const creado = await peticion('/pais', {
        method: 'POST',
        body: JSON.stringify(datos)
      });
      mostrarBanner('ok', 'País creado', `Se registró "${creado.nombre}" con el id ${creado.id}.`);
    }

    limpiarFormulario();
    await cargarPaises({ silencioso: true });
  } catch (error) {
    if (error.status === 400) {
      marcarErroresCampos(error.detalle);
      mostrarBanner(
        'error',
        'Datos inválidos',
        'Revise los campos marcados en rojo. La API rechazó la solicitud (HTTP 400).',
        error.detalle
      );
    } else if (error.status === 409) {
      marcarErroresCampos(error.detalle);
      mostrarBanner('error', 'País duplicado', error.message, error.detalle);
    } else {
      mostrarBanner('error', 'No se pudo guardar el país', error.message, error.detalle);
    }
  } finally {
    btnGuardar.disabled = false;
    btnGuardar.textContent = editandoId ? 'Guardar cambios' : 'Crear país';
  }
});

btnCancelar.addEventListener('click', () => {
  limpiarFormulario();
  ocultarBanner();
});

async function eliminarPais(pais) {
  const confirmado = window.confirm(
    `¿Eliminar el país "${pais.nombre}"?\n\nEsta acción no se puede deshacer.`
  );
  if (!confirmado) return;

  try {
    await peticion(`/pais/${pais.id}`, { method: 'DELETE' });
    mostrarBanner('ok', 'País eliminado', `Se eliminó "${pais.nombre}" de la base de datos.`);

    if (editandoId === pais.id) limpiarFormulario();
    await cargarPaises({ silencioso: true });
  } catch (error) {
    mostrarBanner('error', 'No se pudo eliminar el país', error.message, error.detalle);
  }
}

/* -------------------------------- Ajustes -------------------------------- */

function aplicarApiBase() {
  const valor = apiInput.value.trim().replace(/\/+$/, '');

  if (!/^https?:\/\/.+/i.test(valor)) {
    mostrarBanner('error', 'URL inválida', 'La URL debe comenzar con http:// o https://');
    return false;
  }

  apiBase = valor;
  localStorage.setItem(CLAVE_API, valor);
  return true;
}

btnProbar.addEventListener('click', async () => {
  if (!aplicarApiBase()) return;
  btnProbar.disabled = true;
  try {
    const conectado = await probarConexion(true);
    if (conectado) await cargarPaises({ silencioso: true });
  } finally {
    btnProbar.disabled = false;
  }
});

apiInput.addEventListener('keydown', (evento) => {
  if (evento.key === 'Enter') {
    evento.preventDefault();
    btnProbar.click();
  }
});

btnRecargar.addEventListener('click', () => {
  probarConexion(false);
  cargarPaises();
});

bannerCerrar.addEventListener('click', ocultarBanner);

/* --------------------------------- Arranque ------------------------------ */

function actualizarReloj() {
  horaActual.textContent = new Date().toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

async function iniciar() {
  apiInput.value = apiBase;
  actualizarReloj();
  setInterval(actualizarReloj, 30000);

  const conectado = await probarConexion(false);
  if (conectado) {
    await cargarPaises({ silencioso: true });
  } else {
    // El aviso de error debe quedar visible si el backend o la base de datos fallan.
    const error = ultimoErrorConexion;
    const baseCaida = error && error.status === 503;

    mostrarBanner(
      'error',
      baseCaida ? 'Base de datos no disponible' : 'No se pudo conectar con la API',
      baseCaida
        ? error.detalleTexto || error.message
        : error
          ? error.message
          : `No hay respuesta en ${apiBase}. Verifique que los contenedores estén arriba ` +
            '(`docker compose ps`) y que la URL base sea la correcta.'
    );
    actualizarEstado('error', 'API sin conexión');
    sinDatos.classList.remove('oculto');
  }

  // Monitoreo periódico del estado de la API
  setInterval(async () => {
    const ok = await probarConexion(false);
    if (ok) actualizarEstado('ok', 'API en línea');
  }, 20000);
}

iniciar();
