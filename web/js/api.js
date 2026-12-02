// Cliente de la API (Apps Script). Gestiona token de sesión y caché sin conexión.
import { API_URL } from './config.js';

const CLAVE_TOKEN = 'gg_token';
const CLAVE_USUARIO = 'gg_usuario';
const CLAVE_CACHE = 'gg_cache';
const ACCIONES_CACHEABLES = new Set(['guardias.listar', 'config.datos', 'cambios.listar', 'config.publica', 'computo.resumen', 'incidencias.listar']);

export class ErrorApi extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

function leer(clave) {
  try { return localStorage.getItem(clave); } catch { return null; }
}
function escribir(clave, valor) {
  try {
    if (valor === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, valor);
  } catch { /* almacenamiento no disponible */ }
}

export const sesion = {
  get token() { return leer(CLAVE_TOKEN); },
  get usuario() {
    try { return JSON.parse(leer(CLAVE_USUARIO) || 'null'); } catch { return null; }
  },
  guardar(token, usuario) {
    if (token) escribir(CLAVE_TOKEN, token);
    escribir(CLAVE_USUARIO, JSON.stringify(usuario));
  },
  /** Borra todo dato local (token, usuario y datos guardados para uso sin conexión). */
  borrar() {
    escribir(CLAVE_TOKEN, null);
    escribir(CLAVE_USUARIO, null);
    escribir(CLAVE_CACHE, null);
  }
};

let alCaducarSesion = () => {};
export function onSesionCaducada(fn) { alCaducarSesion = fn; }

export const estadoRed = { sinConexion: false, oyentes: new Set() };
function marcarRed(sin) {
  if (estadoRed.sinConexion === sin) return;
  estadoRed.sinConexion = sin;
  estadoRed.oyentes.forEach((f) => f(sin));
}

function leerCache() {
  try { return JSON.parse(leer(CLAVE_CACHE) || '{}'); } catch { return {}; }
}
function guardarCache(clave, datos) {
  const c = leerCache();
  c[clave] = { datos, fecha: Date.now() };
  const claves = Object.keys(c).sort((a, b) => c[b].fecha - c[a].fecha);
  for (const k of claves.slice(25)) delete c[k]; // límite de entradas
  try { escribir(CLAVE_CACHE, JSON.stringify(c)); } catch { /* lleno */ }
}

function urlApi() {
  return API_URL || new URL('api', window.location.href).toString();
}

/** Llama a una acción. Lanza ErrorApi con mensaje en español. */
export async function llamar(accion, datos = {}) {
  const token = sesion.token;
  const cuerpo = JSON.stringify({ accion, datos, token: token || undefined });
  const claveCache = (sesion.usuario?.id || '') + '|' + accion + '|' + JSON.stringify(datos);
  let respuesta;
  if (typeof window.ggBackendDemo === 'function') { // solo en la demo publicada (dev/demo)
    return procesar(JSON.parse(await window.ggBackendDemo(cuerpo)), accion, token, claveCache);
  }
  try {
    const r = await fetch(urlApi(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: cuerpo,
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store'
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    respuesta = await r.json();
    marcarRed(false);
  } catch (e) {
    if (ACCIONES_CACHEABLES.has(accion)) {
      const c = leerCache()[claveCache];
      if (c) { marcarRed(true); return c.datos; }
    }
    marcarRed(!navigator.onLine);
    throw new ErrorApi('RED', navigator.onLine
      ? 'No se ha podido contactar con el servidor. Inténtalo de nuevo.'
      : 'Sin conexión a internet.');
  }
  return procesar(respuesta, accion, token, claveCache);
}

function procesar(respuesta, accion, token, claveCache) {
  if (!respuesta || typeof respuesta !== 'object') throw new ErrorApi('RED', 'Respuesta no válida del servidor.');
  if (!respuesta.ok) {
    const err = respuesta.error || {};
    if (err.codigo === 'NO_AUTENTICADO' && token) {
      sesion.borrar();
      alCaducarSesion(err.mensaje);
    }
    throw new ErrorApi(err.codigo || 'DESCONOCIDO', err.mensaje || 'Error desconocido.');
  }
  if (ACCIONES_CACHEABLES.has(accion) && token) guardarCache(claveCache, respuesta.datos);
  return respuesta.datos;
}
