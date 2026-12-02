// Utilidades de interfaz. NUNCA se usa innerHTML con datos: todo se crea con textContent.

/**
 * Crea un elemento. attrs: { class, text, on: {click: fn}, dataset, style, ...atributos }.
 * Los hijos pueden ser nodos, textos, null/false (se ignoran) o arrays.
 */
export function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'value') el.value = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  agregar(el, hijos);
  return el;
}

function agregar(el, hijos) {
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
}

export function vaciar(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// ---------- iconos (SVG construidos con createElementNS, sin innerHTML) ----------
const RUTAS_ICONOS = {
  calendario: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  cambios: 'M7 16V4M7 4 3 8M7 4l4 4M17 8v12M17 20l4-4M17 20l-4-4',
  personal: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  ajustes: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  perfil: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  salir: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  mas: 'M12 5v14M5 12h14',
  cerrar: 'M18 6 6 18M6 6l12 12',
  ojo: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  cruz: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  reloj: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  buscar: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  correo: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  planificacion: 'M9 11l2 2 4-4M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  sinconexion: 'M1 1l22 22M16.72 11.06A10.94 10.94 0 0 1 19 12.55M5 12.55a10.94 10.94 0 0 1 5.17-2.39M10.71 5.05A16 16 0 0 1 22.58 9M1.42 9a15.91 15.91 0 0 1 4.7-2.88M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01'
};

export function icono(nombre, clase = 'icono') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', clase);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', RUTAS_ICONOS[nombre] || '');
  svg.append(p);
  return svg;
}

// ---------- avisos ----------
export function aviso(mensaje, tipo = 'ok') {
  let zona = document.getElementById('avisos');
  if (!zona) {
    zona = h('div', { id: 'avisos', class: 'avisos', role: 'status', 'aria-live': 'polite' });
    document.body.append(zona);
  }
  const el = h('div', { class: `aviso aviso-${tipo}`, text: mensaje });
  zona.append(el);
  setTimeout(() => el.classList.add('saliendo'), 4200);
  setTimeout(() => el.remove(), 4600);
}

// ---------- ventanas modales ----------
const pilaModales = [];

/**
 * Abre un modal. Devuelve { cerrar, cuerpo, pie }.
 * opciones: { titulo, contenido (nodo), acciones: [{texto, clase, onClick}], ancho: 'normal'|'ancho', alCerrar }
 */
export function modal({ titulo, contenido, acciones = [], ancho = 'normal', alCerrar, apilar = false } = {}) {
  if (!apilar) while (pilaModales.length) pilaModales[pilaModales.length - 1].cerrar();
  const anterior = document.activeElement;
  const cuerpo = h('div', { class: 'modal-cuerpo' }, contenido);
  const pie = h('div', { class: 'modal-pie' });
  const idTitulo = 'modal-titulo-' + Math.random().toString(36).slice(2);
  const caja = h('div', { class: `modal modal-${ancho}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': idTitulo },
    h('div', { class: 'modal-cabecera' },
      h('h2', { id: idTitulo, text: titulo }),
      h('button', { class: 'boton-icono', type: 'button', 'aria-label': 'Cerrar', on: { click: () => api.cerrar() } }, icono('cerrar'))
    ),
    cuerpo, pie);
  const fondo = h('div', { class: 'modal-fondo', on: { mousedown: (e) => { if (e.target === fondo) api.cerrar(); } } }, caja);

  function teclas(e) {
    if (pilaModales[pilaModales.length - 1] !== api) return; // solo actúa el modal superior
    if (e.key === 'Escape') api.cerrar();
    if (e.key === 'Tab') {
      const foco = [...caja.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((x) => !x.disabled && x.offsetParent !== null);
      if (!foco.length) return;
      const primero = foco[0], ultimo = foco[foco.length - 1];
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    }
  }

  const api = {
    cuerpo, pie, caja,
    cerrar() {
      if (!fondo.isConnected) return;
      fondo.remove();
      document.removeEventListener('keydown', teclas);
      const i = pilaModales.indexOf(api);
      if (i >= 0) pilaModales.splice(i, 1);
      if (!pilaModales.length) document.body.classList.remove('sin-scroll');
      if (anterior && anterior.focus) anterior.focus();
      if (alCerrar) alCerrar();
    },
    fijarAcciones(lista) {
      vaciar(pie);
      for (const a of lista) {
        pie.append(h('button', {
          type: a.tipo || 'button', class: a.clase || 'boton', text: a.texto,
          form: a.form, on: a.onClick ? { click: a.onClick } : null
        }));
      }
    }
  };
  api.fijarAcciones(acciones);
  document.addEventListener('keydown', teclas);
  document.body.classList.add('sin-scroll');
  document.body.append(fondo);
  pilaModales.push(api);
  const primerCampo = caja.querySelector('input, select, textarea') || caja.querySelector('.modal-pie button');
  if (primerCampo) primerCampo.focus();
  return api;
}

export function confirmar(titulo, mensaje, textoAceptar = 'Aceptar', peligro = false) {
  return new Promise((resolver) => {
    let resuelto = false;
    const m = modal({
      apilar: true,
      titulo,
      contenido: h('p', { text: mensaje }),
      alCerrar: () => { if (!resuelto) resolver(false); },
      acciones: [
        { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
        { texto: textoAceptar, clase: peligro ? 'boton boton-peligro' : 'boton', onClick: () => { resuelto = true; m.cerrar(); resolver(true); } }
      ]
    });
  });
}

// ---------- formularios ----------
export function campo(etiqueta, control, ayuda) {
  const id = control.id || ('c-' + Math.random().toString(36).slice(2));
  control.id = id;
  return h('div', { class: 'campo' },
    h('label', { for: id, text: etiqueta }),
    control,
    ayuda ? h('small', { class: 'ayuda', text: ayuda }) : null);
}

export function selector(opciones, valor, attrs = {}) {
  const s = h('select', attrs);
  for (const o of opciones) {
    const op = h('option', { value: o.valor, text: o.texto });
    if (o.valor === valor) op.selected = true;
    if (o.deshabilitado) op.disabled = true;
    s.append(op);
  }
  return s;
}

/** Desactiva un botón mientras dura la promesa. */
export async function conCarga(boton, fn) {
  if (boton.disabled) return undefined;
  const texto = boton.textContent;
  boton.disabled = true;
  boton.classList.add('cargando');
  try {
    return await fn();
  } finally {
    boton.disabled = false;
    boton.classList.remove('cargando');
    boton.textContent = texto;
  }
}

export function mensajeError(contenedor, texto) {
  let el = contenedor.querySelector('.error-formulario');
  if (!texto) { if (el) el.remove(); return; }
  if (!el) { el = h('p', { class: 'error-formulario', role: 'alert' }); contenedor.prepend(el); }
  el.textContent = texto;
}

// ---------- fechas ----------
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function fechaISO(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function aFecha(txt) {
  const [f, hm = '00:00'] = txt.split('T');
  const [y, m, d] = f.split('-').map(Number);
  const [hh, mm] = hm.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
}

/** "2026-12-05T08:00" -> "vie 5 dic 2026, 08:00" */
export function fechaLarga(txt, conHora = true) {
  const d = aFecha(txt);
  const base = `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
  return conHora && txt.includes('T') ? `${base}, ${txt.slice(11, 16)}` : base;
}

export function rangoGuardia(g) {
  const mismaFecha = g.inicio.slice(0, 10) === g.fin.slice(0, 10);
  return `${fechaLarga(g.inicio)} → ${mismaFecha ? g.fin.slice(11, 16) : fechaLarga(g.fin)}`;
}

export function ahoraLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${fechaISO(d)}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fechaHoraDeIso(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Punto de color de un tipo de guardia (color validado en backend como #rrggbb). */
export function punto(color) {
  const c = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#94a3b8';
  return h('span', { class: 'punto', style: { background: c }, 'aria-hidden': 'true' });
}

/** Pide el motivo de una autorización excepcional (Instrucción 1-2027, Cap. IV.2). Devuelve el motivo o null. */
export function pedirAutorizacion(mensaje) {
  return new Promise((resolver) => {
    let resuelto = false;
    const motivo = h('textarea', { rows: 2, maxlength: 200, placeholder: 'Ej.: Conformidad del Jefe de Zona Básica (nombre y fecha)' });
    const form = h('form', { class: 'formulario', novalidate: true },
      h('p', { class: 'aviso-regla', text: mensaje }),
      campo('Motivo de la autorización (queda registrado)', motivo));
    form.addEventListener('submit', (e) => e.preventDefault());
    const m = modal({
      apilar: true,
      titulo: 'Autorización excepcional',
      contenido: form,
      alCerrar: () => { if (!resuelto) resolver(null); },
      acciones: [
        { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
        { texto: 'Autorizar y guardar', clase: 'boton', onClick: () => {
          if (!motivo.value.trim()) return mensajeError(form, 'Indica el motivo de la autorización.');
          resuelto = true; m.cerrar(); resolver(motivo.value.trim());
        } }
      ]
    });
  });
}

/**
 * Ejecuta fn(extra). Si el servidor exige autorización excepcional, la pide y reintenta con ella.
 * Devuelve el resultado, o undefined si se cancela.
 */
export async function conAutorizacion(fn) {
  try {
    return await fn({});
  } catch (e) {
    if (e.codigo !== 'REQUIERE_AUTORIZACION') throw e;
    const motivo = await pedirAutorizacion(e.message);
    if (!motivo) return undefined;
    return fn({ autorizarExcepcion: true, motivoExcepcion: motivo });
  }
}

export const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** 'festivo' para sábados, domingos y festivos; 'laborable' en otro caso. */
export function tipoDia(fecha, festivos) {
  const d = aFecha(fecha).getDay();
  return d === 0 || d === 6 || (festivos || []).some((f) => f.fecha === fecha) ? 'festivo' : 'laborable';
}

/** Duración nominal en horas (igual que el servidor: sin efecto de cambios de hora). */
export function duracionHoras(g) {
  return (Date.parse(g.fin + ':00Z') - Date.parse(g.inicio + ':00Z')) / 36e5;
}
