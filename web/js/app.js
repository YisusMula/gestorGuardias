// Arranque, enrutado (hash) y estructura común de la aplicación.
import { llamar, sesion, onSesionCaducada, estadoRed } from './api.js';
import { h, vaciar, icono, aviso } from './ui.js';
import * as vLogin from './vistas/login.js';
import * as vCalendario from './vistas/calendario.js';
import * as vCambios from './vistas/cambios.js';
import * as vPersonal from './vistas/personal.js';
import * as vAjustes from './vistas/ajustes.js';
import * as vPerfil from './vistas/perfil.js';
import * as vComputo from './vistas/computo.js';
import * as vPlanificacion from './vistas/planificacion.js';
import * as vImportar from './vistas/importar.js';

const raiz = document.getElementById('app');

const RUTAS = {
  '/login': { vista: vLogin.login, publica: true },
  '/recuperar': { vista: vLogin.recuperar, publica: true },
  '/restablecer': { vista: vLogin.restablecer, publica: true, siempre: true },
  '/calendario': { vista: vCalendario.render, titulo: 'Calendario', icono: 'calendario' },
  '/cambios': { vista: vCambios.render, titulo: 'Permutas', icono: 'cambios' },
  '/computo': { vista: vComputo.render, titulo: 'Cómputo', icono: 'reloj' },
  '/planificacion': { vista: vPlanificacion.render, titulo: 'Planificación', icono: 'planificacion', roles: ['admin', 'sa'] },
  '/importar': { vista: vImportar.render, titulo: 'Importar cuadrante', icono: 'planificacion', roles: ['admin', 'sa'], oculta: true, padre: '/planificacion' },
  '/personal': { vista: vPersonal.render, titulo: 'Personal', icono: 'personal', roles: ['admin', 'sa'] },
  '/ajustes': { vista: vAjustes.render, titulo: 'Ajustes', icono: 'ajustes', roles: ['sa'] },
  '/perfil': { vista: vPerfil.render, titulo: 'Mi perfil', icono: 'perfil' }
};

export const estado = {
  usuario: null,
  centro: 'Gestor de guardias',
  datos: { categorias: [], tipos: [], festivos: [], periodos: [], centros: [], reglas: {}, tiposPersonal: {}, causasIncidencia: {} },
  pendientes: 0
};

let destruirVistaActual = null;
let ultimaRuta = null;
let turno = 0; // identifica el último pintado: descarta vistas que terminan de cargar tras cambiar de apartado

export function navegar(ruta) {
  if (location.hash === '#' + ruta) renderizar();
  else location.hash = ruta;
}

function rutaActual() {
  const hash = location.hash.replace(/^#/, '') || '/calendario';
  const [ruta, consulta = ''] = hash.split('?');
  return { ruta, params: new URLSearchParams(consulta) };
}

export function esAdmin() {
  return estado.usuario && (estado.usuario.rol === 'admin' || estado.usuario.rol === 'sa');
}

export async function cargarDatosComunes() {
  try {
    estado.datos = await llamar('config.datos');
  } catch { /* se reintentará */ }
}

/** Recalcula la insignia de «Permutas». Una vista que ya tenga las listas puede pasarlas para no volver a pedirlas. */
export async function actualizarPendientes(listas) {
  if (!estado.usuario) return;
  try {
    const cambios = listas ? listas.cambios : await llamar('cambios.listar');
    const yo = estado.usuario.id;
    const incidencias = !esAdmin() ? [] : listas ? listas.incidencias : await llamar('incidencias.listar');
    estado.pendientes = cambios.filter((c) =>
      (c.estado === 'pendiente_companero' && c.destinatario.id === yo) ||
      (c.estado === 'pendiente_admin' && esAdmin() && c.solicitante.id !== yo && c.destinatario.id !== yo)).length +
      incidencias.filter((i) => i.estado === 'abierta').length;
  } catch { /* sin conexión */ }
  document.querySelectorAll('[data-insignia="cambios"]').forEach((el) => {
    el.textContent = estado.pendientes ? String(estado.pendientes) : '';
    el.hidden = !estado.pendientes;
  });
}

export function iniciarSesion(token, usuario) {
  sesion.guardar(token, usuario);
  estado.usuario = usuario;
  cargarDatosComunes().then(() => navegar('/calendario'));
}

export async function cerrarSesion(mensaje) {
  const token = sesion.token;
  if (token) { try { await llamar('auth.logout'); } catch { /* da igual */ } }
  sesion.borrar();
  estado.usuario = null;
  estado.datos = { categorias: [], tipos: [], festivos: [], periodos: [], centros: [], reglas: {}, tiposPersonal: {}, causasIncidencia: {} };
  if (mensaje) aviso(mensaje, 'info');
  navegar('/login');
}

onSesionCaducada((mensaje) => {
  estado.usuario = null;
  aviso(mensaje || 'Tu sesión ha caducado.', 'info');
  navegar('/login');
});

function enlacesNavegacion() {
  return Object.entries(RUTAS)
    .filter(([, r]) => !r.publica && !r.oculta && (!r.roles || r.roles.includes(estado.usuario.rol)))
    .map(([ruta, r]) => ({ ruta, ...r }));
}

function estructura(rutaActiva) {
  const enlaces = enlacesNavegacion();
  const crearEnlace = (e, clase) => h('a', {
    href: '#' + e.ruta, class: clase + (e.ruta === rutaActiva ? ' activo' : ''),
    'aria-current': e.ruta === rutaActiva ? 'page' : null
  },
  icono(e.icono), h('span', { text: e.titulo }),
  e.ruta === '/cambios' ? h('span', { class: 'insignia', dataset: { insignia: 'cambios' }, hidden: !estado.pendientes, text: estado.pendientes || '' }) : null);

  const bandaRed = h('div', { class: 'banda-red', hidden: !estadoRed.sinConexion },
    icono('sinconexion'), h('span', { text: 'Sin conexión: se muestran los últimos datos guardados.' }));

  const principal = h('main', { id: 'principal', class: 'principal', tabindex: '-1' });
  const nodo = h('div', { class: 'estructura' },
    h('a', { href: '#principal', class: 'saltar', text: 'Saltar al contenido' }),
    h('header', { class: 'cabecera' },
      h('a', { href: '#/calendario', class: 'marca' },
        h('span', { class: 'marca-logo' }, icono('cruz')),
        h('span', { class: 'marca-texto' },
          h('strong', { text: estado.centro }),
          h('small', { text: 'Gestor de guardias' }))),
      h('nav', { class: 'nav-superior', 'aria-label': 'Principal' }, enlaces.map((e) => crearEnlace(e, 'nav-enlace'))),
      h('div', { class: 'usuario-cabecera' },
        h('span', { class: 'usuario-nombre', text: estado.usuario.nombre }),
        h('button', { class: 'boton-icono', type: 'button', title: 'Cerrar sesión', 'aria-label': 'Cerrar sesión', on: { click: () => cerrarSesion() } }, icono('salir')))),
    bandaRed,
    principal,
    h('nav', { class: 'nav-inferior', 'aria-label': 'Principal (móvil)' }, enlaces.map((e) => crearEnlace(e, 'nav-inferior-enlace'))));

  estadoRed.oyentes.clear();
  estadoRed.oyentes.add((sin) => { bandaRed.hidden = !sin; });
  return { nodo, principal };
}

async function renderizar() {
  const { ruta, params } = rutaActual();
  const def = RUTAS[ruta];
  if (!def) return navegar(estado.usuario ? '/calendario' : '/login');

  if (!def.publica && !estado.usuario) return navegar('/login');
  if (def.publica && !def.siempre && estado.usuario) return navegar('/calendario');
  if (def.roles && !def.roles.includes(estado.usuario.rol)) return navegar('/calendario');

  if (destruirVistaActual) { try { destruirVistaActual(); } catch { /* nada */ } destruirVistaActual = null; }
  const miTurno = ++turno;
  vaciar(raiz);
  document.title = (def.titulo ? def.titulo + ' · ' : '') + estado.centro;

  const ctx = { estado, params, navegar, esAdmin, actualizarPendientes, iniciarSesion, cerrarSesion, cargarDatosComunes };
  if (def.publica) {
    const cont = h('div', { class: 'pantalla-acceso' });
    raiz.append(cont);
    await montar(def, cont, ctx, miTurno);
  } else {
    const { nodo, principal } = estructura(def.padre || ruta);
    raiz.append(nodo);
    if (ultimaRuta !== null && ultimaRuta !== ruta) principal.focus({ preventScroll: true });
    ultimaRuta = ruta;
    await montar(def, principal, ctx, miTurno);
    if (miTurno === turno && ruta !== '/cambios') actualizarPendientes(); // esa vista ya los calcula
  }
}

async function montar(def, contenedor, ctx, miTurno) {
  const destruir = await def.vista(contenedor, ctx) || null;
  if (miTurno === turno) destruirVistaActual = destruir;
  else if (destruir) destruir();
}

async function arrancar() {
  try {
    const pub = await llamar('config.publica');
    estado.centro = pub.nombreCentro || estado.centro;
  } catch { /* sin conexión */ }

  if (sesion.token) {
    try {
      estado.usuario = await llamar('auth.yo');
      sesion.guardar(null, estado.usuario);
    } catch (e) {
      // Sin conexión: se usa el usuario guardado para consultar datos guardados
      estado.usuario = e.codigo === 'RED' ? sesion.usuario : null;
    }
    if (estado.usuario) await cargarDatosComunes();
  }
  window.addEventListener('hashchange', renderizar);
  window.addEventListener('online', () => { estadoRed.oyentes.forEach((f) => f(false)); });
  await renderizar();
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* opcional */ });
}

// Protección contra clickjacking: GitHub Pages no permite enviar cabeceras anti-iframe.
if (window.top !== window.self && typeof window.ggBackendDemo !== 'function') {
  raiz.replaceChildren(h('p', { class: 'noscript', text: 'Por seguridad, esta aplicación no puede abrirse dentro de otra página.' }));
} else {
  arrancar();
}
