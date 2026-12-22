// Importar un cuadrante: PDF leído en este dispositivo (sin ninguna API) o JSON obtenido de un chat de IA.
// 1) Leer el archivo · 2) Revisar personas, marcas y mes · 3) Comprobar con el reglamento · 4) Importar.
import { llamar } from '../api.js';
import { h, icono, modal, campo, selector, conCarga, mensajeError, aviso, confirmar, fechaLarga, punto } from '../ui.js';
import { crearIndicePersonas, resolverPersona, leerJson, promptIa, normalizar, MAX_FILAS } from '../importacion.js';

// Marcas que normalmente NO son guardias (libranzas, vacaciones, permisos…): se desmarcan por defecto
const MARCAS_NO_GUARDIA = new Set(['L', 'LIB', 'LIBRE', 'LIBRANZA', 'LD', 'V', 'VAC', 'VACACIONES', 'D', 'DES', 'DESC',
  'DESCANSO', 'B', 'BAJA', 'IT', 'P', 'PER', 'PERM', 'PERMISO', 'AP', 'AUS', 'AUSENCIA', 'F', 'FEST', 'X-', '-', '0']);
const ESTADOS = {
  nueva: { texto: 'Nueva', clase: 'etiqueta-ok' },
  autorizada: { texto: 'Nueva (autorizada)', clase: 'etiqueta-ok' },
  existe: { texto: 'Ya existía', clase: 'etiqueta-neutra' },
  aviso: { texto: 'Requiere autorización', clase: 'etiqueta-aviso' },
  error: { texto: 'No válida', clase: 'etiqueta-error' }
};

const claveMarca = (m) => String(m || '').toUpperCase().replace(/[.\s]/g, '');
const claveEtiqueta = (t) => normalizar(t);

export async function render(cont, ctx) {
  const datos = ctx.estado.datos;
  let personal;
  try {
    personal = (await llamar('usuarios.listar')).filter((u) => u.activo);
  } catch (e) {
    cont.append(h('p', { class: 'error-formulario', text: e.message }));
    return;
  }
  const indice = crearIndicePersonas(personal);
  const conGuardias = personal.filter((u) => u.tipoPersonal !== 'ninguno')
    .sort((a, b) => `${a.apellidos} ${a.nombre}`.localeCompare(`${b.apellidos} ${b.nombre}`, 'es'));
  const nombreDe = (id) => { const u = indice.porId.get(id); return u ? `${u.nombre} ${u.apellidos}`.trim() : '—'; };

  const hoy = new Date();
  const siguiente = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
  const est = {
    origen: '', tipo: '', paginas: null, analisis: null, textoJson: '', crudas: [],
    mes: { anio: siguiente.getFullYear(), mes: siguiente.getMonth() + 1 }, mesDetectado: false,
    mapeo: new Map(), marcas: new Map(), excluidas: new Set(),
    simulacion: null, enviadas: [], version: 0
  };

  const zonaRevision = h('div', { class: 'lista-secciones' });
  const zonaResultado = h('div', { class: 'lista-secciones' });
  const estadoLectura = h('p', { class: 'texto-suave', 'aria-live': 'polite' });

  // ---------- 1. elegir el archivo ----------
  const entradaPdf = h('input', { type: 'file', accept: '.pdf,application/pdf', id: 'archivo-pdf' });
  const entradaJson = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', id: 'archivo-json' });
  const textoJson = h('textarea', { rows: 5, placeholder: 'Pega aquí el JSON que te ha devuelto el chat de IA', id: 'texto-json', spellcheck: false });

  cont.append(
    h('div', { class: 'titulo-pagina' },
      h('div', {},
        h('h1', { text: 'Importar cuadrante' }),
        h('p', { class: 'texto-suave', text: 'Carga las guardias desde el PDF del cuadrante o desde un JSON. Antes de guardar nada, cada guardia se comprueba con el reglamento y podrás revisar el resultado.' })),
      h('a', { href: '#/planificacion', class: 'boton boton-secundario', text: 'Volver a Planificación' })),
    h('section', { class: 'seccion' },
      h('h2', { text: '1. Elige el archivo' }),
      h('div', { class: 'rejilla-2 opciones-importacion' },
        h('article', { class: 'tarjeta' },
          h('h3', {}, icono('calendario'), ' PDF del cuadrante'),
          h('p', { text: 'Se lee en este dispositivo: el archivo no se envía a ningún sitio. Funciona con PDFs generados por ordenador (exportados desde Excel, Word o un programa de gestión).' }),
          h('p', { class: 'texto-suave pequeno', text: 'Formatos reconocidos: listado por días, tabla de personas × días (1…31) y calendario mensual. Si es un escaneo o una foto, usa la opción del chat de IA.' }),
          campo('Archivo PDF', entradaPdf)),
        h('article', { class: 'tarjeta' },
          h('h3', {}, icono('cambios'), ' JSON de un chat de IA'),
          h('p', { text: 'Para PDFs escaneados o con formatos poco habituales: pide a un chat de IA que convierta el cuadrante en JSON y pégalo aquí.' }),
          h('button', { type: 'button', class: 'boton boton-secundario', on: { click: verInstrucciones } }, 'Ver instrucciones para el chat'),
          campo('JSON', textoJson),
          h('div', { class: 'barra-herramientas' },
            h('label', { class: 'boton boton-secundario selector-archivo' }, 'Elegir archivo .json', entradaJson),
            h('button', { type: 'button', class: 'boton', on: { click: (e) => conCarga(e.currentTarget, () => cargarJson(textoJson.value, 'JSON pegado')) } }, 'Leer JSON')))),
      estadoLectura),
    zonaRevision,
    zonaResultado);
  entradaJson.classList.add('oculto-accesible');

  entradaPdf.addEventListener('change', () => { if (entradaPdf.files[0]) cargarPdf(entradaPdf.files[0]); });
  entradaJson.addEventListener('change', async () => {
    const f = entradaJson.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { aviso('El archivo JSON es demasiado grande.', 'error'); return; }
    textoJson.value = await f.text();
    cargarJson(textoJson.value, f.name);
  });

  function verInstrucciones() {
    const texto = h('textarea', { rows: 14, readonly: true, class: 'texto-instrucciones', value: promptIa(datos.categorias), 'aria-label': 'Instrucciones para el chat de IA' });
    const m = modal({
      titulo: 'Instrucciones para el chat de IA', ancho: 'ancho',
      contenido: h('div', { class: 'formulario' },
        h('p', { class: 'aviso-regla', text: 'Protección de datos: el cuadrante contiene datos personales del personal. Antes de subirlo a un chat de IA externo, confirma que tu organización lo permite (por ejemplo, la herramienta de IA corporativa). La opción de PDF de esta aplicación no envía el archivo a ningún sitio.' }),
        h('ol', { class: 'pasos' },
          h('li', { text: 'Abre el chat de IA, adjunta el PDF del cuadrante y pega estas instrucciones.' }),
          h('li', { text: 'Copia el bloque JSON de la respuesta y pégalo en esta página (o guárdalo como archivo .json).' }),
          h('li', { text: 'Revisa la comprobación antes de importar: la IA puede equivocarse.' })),
        texto),
      acciones: [
        { texto: 'Cerrar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
        { texto: 'Copiar instrucciones', clase: 'boton', onClick: async () => {
          try { await navigator.clipboard.writeText(texto.value); aviso('Instrucciones copiadas.'); } catch {
            texto.select();
            aviso('Selecciona el texto y cópialo con Ctrl+C (o mantén pulsado en el móvil).', 'info');
          }
        } }]
    });
  }

  // ---------- lectura ----------
  async function cargarPdf(archivo) {
    estadoLectura.textContent = 'Leyendo el PDF en este dispositivo…';
    try {
      const { extraerPaginas, analizarPaginas } = await import('../lector-pdf.js');
      est.paginas = await extraerPaginas(archivo);
      est.analizar = () => analizarPaginas(est.paginas, indice, est.mes);
      est.tipo = 'pdf';
      est.origen = archivo.name.slice(0, 100);
      est.mesDetectado = false;
      reiniciar();
      analizar(true);
    } catch (e) {
      estadoLectura.textContent = '';
      aviso(e.message || 'No se ha podido leer el PDF.', 'error');
    }
  }

  function analizar(primeraVez) {
    let a = est.analizar();
    if (primeraVez && a.mesDetectado) {
      est.mes = a.mesDetectado;
      est.mesDetectado = true;
      a = est.analizar();
    }
    est.analisis = a;
    est.crudas = a.filas.map((f) => ({ ...f, userId: f.userId || resolverPersona(indice, f.etiqueta).userId || null }));
    prepararMarcas();
    if (!a.conTexto) {
      estadoLectura.textContent = '';
      zonaRevision.replaceChildren(h('p', { class: 'aviso-regla', text: 'Este PDF no contiene texto (parece escaneado o una foto). Usa la opción del chat de IA, o exporta el cuadrante a PDF desde el programa original.' }));
      zonaResultado.replaceChildren();
      return;
    }
    estadoLectura.textContent = `PDF leído: ${est.paginas.length} página(s).`;
    pintarRevision();
  }

  function cargarJson(texto, origen) {
    try {
      est.textoJson = texto;
      est.tipo = 'json';
      est.origen = String(origen).slice(0, 100);
      reiniciar();
      leerFilasJson();
      estadoLectura.textContent = `JSON leído: ${est.crudas.length} elementos.`;
      pintarRevision();
    } catch (e) {
      aviso(e.message, 'error');
    }
  }

  function leerFilasJson() {
    est.crudas = leerJson(est.textoJson, est.mes).map((f) => ({
      ...f,
      userId: f.error ? null : resolverPersona(indice, f.etiqueta, { colegiado: f.colegiado, email: f.email }).userId || null
    }));
    prepararMarcas();
  }

  function reiniciar() {
    est.desde = undefined;
    est.hasta = undefined;
    est.catsSustituir = undefined;
    est.mapeo = new Map();
    est.marcas = new Map();
    est.excluidas = new Set();
    invalidar();
  }

  function prepararMarcas() {
    for (const f of est.crudas) {
      if (!f.marca) continue;
      const k = claveMarca(f.marca);
      if (!est.marcas.has(k)) est.marcas.set(k, !MARCAS_NO_GUARDIA.has(k));
    }
  }

  function invalidar() {
    est.simulacion = null;
    est.version++;
    zonaResultado.replaceChildren();
  }

  // ---------- filas efectivas ----------
  function personaDe(f) {
    const k = claveEtiqueta(f.etiqueta);
    return est.mapeo.has(k) ? est.mapeo.get(k) : f.userId;
  }

  function filasEfectivas() {
    const res = [];
    est.crudas.forEach((f, i) => {
      if (f.error || !f.fecha || est.excluidas.has(i)) return;
      if (f.marca && est.marcas.get(claveMarca(f.marca)) === false) return;
      const userId = personaDe(f);
      if (!userId) return;
      res.push({ i, userId, fecha: f.fecha, notas: f.notas || '' });
    });
    return res;
  }

  // ---------- 2. revisión ----------
  function pintarRevision() {
    invalidar();
    const crudas = est.crudas;
    const efectivas = filasEfectivas();
    const sinFecha = crudas.filter((f) => !f.fecha).length;
    const conError = crudas.filter((f) => f.error).length;
    const dudas = crudas.filter((f) => f.duda).length;
    const fechas = efectivas.map((f) => f.fecha).sort();

    // personas del archivo
    const grupos = new Map();
    crudas.forEach((f) => {
      if (f.error || !f.etiqueta) return;
      if (f.marca && est.marcas.get(claveMarca(f.marca)) === false) return; // libranzas, vacaciones…
      const k = claveEtiqueta(f.etiqueta);
      if (!grupos.has(k)) grupos.set(k, { etiqueta: f.etiqueta, cuenta: 0, auto: f.userId });
      grupos.get(k).cuenta++;
    });
    const listaGrupos = [...grupos.entries()].map(([k, g]) => ({ k, ...g, actual: est.mapeo.has(k) ? est.mapeo.get(k) : g.auto }))
      .sort((a, b) => (a.actual ? 1 : 0) - (b.actual ? 1 : 0) || a.etiqueta.localeCompare(b.etiqueta, 'es'));
    const sinIdentificar = listaGrupos.filter((g) => !g.actual);

    const formatos = est.analisis ? [...new Set(est.analisis.paginas.map((p) => ({ matriz: 'tabla persona × día', calendario: 'calendario mensual', lista: 'listado por días' })[p.formato]))] : [];
    const resumen = h('article', { class: 'tarjeta' },
      h('p', {}, h('strong', { text: `${efectivas.length} guardias` }),
        ` de ${new Set(efectivas.map((f) => f.userId)).size} personas`,
        fechas.length ? ` entre el ${fechaLarga(fechas[0], false)} y el ${fechaLarga(fechas[fechas.length - 1], false)}` : '',
        est.tipo === 'pdf' && formatos.length ? `. Formato detectado: ${formatos.join(', ')}.` : '.'),
      sinIdentificar.length ? h('p', { class: 'aviso-regla', text: `Hay ${sinIdentificar.length} nombre(s) del archivo sin identificar: asígnalos abajo o se ignorarán (y, si sustituyes, perderían sus guardias de esas fechas).` }) : null,
      sinFecha ? h('p', { class: 'aviso-regla', text: `${sinFecha} entrada(s) sin fecha reconocible se ignorarán.` }) : null,
      conError ? h('p', { class: 'aviso-regla', text: `${conError} elemento(s) del JSON no tienen el formato esperado y se ignorarán.` }) : null,
      dudas ? h('p', { class: 'aviso-regla', text: `La IA ha marcado ${dudas} entrada(s) con DUDA: revísalas en la comprobación.` }) : null,
      est.tipo === 'pdf' && est.analisis && est.analisis.sinFecha ? h('p', { class: 'texto-suave pequeno', text: `${est.analisis.sinFecha} nombre(s) aparecen antes de cualquier fecha y se han ignorado.` }) : null,
      est.tipo === 'pdf' ? h('p', { class: 'texto-suave pequeno', text: 'En un PDF solo se reconocen los nombres del personal dado de alta. Si falta alguien, comprueba su nombre en Personal.' }) : null);

    // mes por defecto
    const entradaMes = h('input', { type: 'month', value: `${est.mes.anio}-${String(est.mes.mes).padStart(2, '0')}`, id: 'mes-cuadrante' });
    entradaMes.addEventListener('change', () => {
      const [a, m] = entradaMes.value.split('-').map(Number);
      if (!a || !m) return;
      est.mes = { anio: a, mes: m };
      if (est.tipo === 'pdf') analizar(false); else { try { leerFilasJson(); pintarRevision(); } catch (e) { aviso(e.message, 'error'); } }
    });
    const bloqueMes = h('div', { class: 'tarjeta' },
      campo('Mes del cuadrante', entradaMes, est.mesDetectado
        ? 'Detectado en el PDF. Se usa para las fechas que solo indican el día.'
        : 'Se usa para las fechas que solo indican el día. Compruébalo: no se ha encontrado en el archivo.'));

    // personas
    const opciones = [{ valor: '', texto: '— No importar —' }, ...conGuardias.map((u) => ({ valor: u.id, texto: `${u.apellidos ? u.apellidos + ', ' : ''}${u.nombre} (${u.categoria})` }))];
    const tablaPersonas = h('div', { class: 'tabla-envoltura' }, h('table', { class: 'tabla tabla-compacta' },
      h('thead', {}, h('tr', {}, ['Nombre en el archivo', 'Guardias', 'Profesional en la aplicación'].map((t) => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, listaGrupos.map((g) => {
        const sel = selector(opciones, g.actual || '', { 'aria-label': `Profesional para «${g.etiqueta}»` });
        sel.addEventListener('change', () => { est.mapeo.set(g.k, sel.value); pintarRevision(); });
        return h('tr', { class: g.actual ? '' : 'fila-pendiente' },
          h('td', { 'data-etiqueta': 'Nombre en el archivo' }, h('strong', { text: g.etiqueta })),
          h('td', { 'data-etiqueta': 'Guardias', class: 'num', text: g.cuenta }),
          h('td', { 'data-etiqueta': 'Profesional' }, sel));
      }))));

    // marcas
    const bloqueMarcas = est.marcas.size ? h('div', { class: 'tarjeta' },
      h('h3', { text: '¿Qué marcas de la tabla son guardias?' }),
      h('p', { class: 'texto-suave pequeno', text: 'Se han desmarcado las que suelen indicar libranzas, vacaciones o permisos.' }),
      h('div', { class: 'grupo-casillas en-linea' }, [...est.marcas.entries()].sort().map(([k, v]) => {
        const cb = h('input', { type: 'checkbox', checked: v });
        cb.addEventListener('change', () => { est.marcas.set(k, cb.checked); pintarRevision(); });
        const n = est.crudas.filter((f) => claveMarca(f.marca) === k).length;
        return h('label', { class: 'casilla' }, cb, ` «${k}» (${n})`);
      }))) : null;

    // opciones de importación
    const cats = [...new Set(efectivas.map((f) => (indice.porId.get(f.userId) || {}).categoria).filter(Boolean))];
    const chkSustituir = h('input', { type: 'checkbox', id: 'opt-sustituir', checked: est.sustituir !== undefined ? est.sustituir : true });
    const desde = h('input', { type: 'date', value: est.desde || fechas[0] || '', id: 'opt-desde' });
    const hasta = h('input', { type: 'date', value: est.hasta || fechas[fechas.length - 1] || '', id: 'opt-hasta' });
    const casCats = datos.categorias.map((c) => {
      const cb = h('input', { type: 'checkbox', value: c, checked: est.catsSustituir ? est.catsSustituir.includes(c) : cats.includes(c) });
      return { c, cb, nodo: h('label', { class: 'casilla' }, cb, ' ', c) };
    });
    const chkNotificar = h('input', { type: 'checkbox', id: 'opt-notificar', checked: !!est.notificar });
    const chkAutorizar = h('input', { type: 'checkbox', id: 'opt-autorizar', checked: !!est.autorizar });
    const motivo = h('input', { type: 'text', maxlength: 200, value: est.motivo || '', placeholder: 'Ej.: Cuadrante aprobado por la Dirección de AP el 15/11', id: 'opt-motivo' });
    const leerOpciones = () => {
      est.sustituir = chkSustituir.checked;
      est.rango = { desde: desde.value, hasta: hasta.value, categorias: casCats.filter((x) => x.cb.checked).map((x) => x.c) };
      est.notificar = chkNotificar.checked; est.autorizar = chkAutorizar.checked; est.motivo = motivo.value;
      invalidar();
    };
    [chkSustituir, desde, hasta, chkNotificar, chkAutorizar, motivo, ...casCats.map((x) => x.cb)].forEach((el) => el.addEventListener('change', leerOpciones));
    // Solo lo que se toca a mano se conserva al repintar. Lo demás sigue al archivo: con un rango antiguo
    // (p. ej. al corregir el mes) se sustituirían guardias de otras fechas.
    desde.addEventListener('change', () => { est.desde = desde.value; });
    hasta.addEventListener('change', () => { est.hasta = hasta.value; });
    casCats.forEach((x) => x.cb.addEventListener('change', () => { est.catsSustituir = est.rango.categorias; })); // leerOpciones ya ha actualizado el rango
    leerOpciones();

    const opcionesForm = h('div', { class: 'tarjeta formulario' },
      h('label', { class: 'casilla' }, chkSustituir, ' Sustituir las guardias existentes en estas fechas y categorías por las del archivo'),
      h('div', { class: 'rejilla-formulario' }, campo('Desde', desde), campo('Hasta', hasta),
        h('fieldset', { class: 'grupo-casillas campo-ancho en-linea' }, h('legend', { text: 'Categorías que se sustituyen' }), casCats.map((x) => x.nodo))),
      h('p', { class: 'texto-suave pequeno', text: 'Si está marcado, se eliminan las guardias de ese rango y categorías que no estén en el archivo (se anulan sus permutas pendientes). Si no, solo se añaden las nuevas.' }),
      h('label', { class: 'casilla' }, chkNotificar, ' Avisar por correo a las personas cuyas guardias cambien'),
      h('label', { class: 'casilla' }, chkAutorizar, ' Autorizar excepcionalmente las coincidencias de dos profesionales del mismo EAP y categoría (conformidad del Jefe de Zona)'),
      campo('Motivo de la autorización', motivo));

    const botonComprobar = h('button', { type: 'button', class: 'boton', on: { click: (e) => conCarga(e.currentTarget, simular) } }, 'Comprobar con el reglamento');

    zonaRevision.replaceChildren(
      h('section', { class: 'seccion' }, h('h2', { text: '2. Revisa lo detectado' }), resumen,
        est.tipo === 'pdf' || est.crudas.some((f) => f.dependeMes) ? bloqueMes : null,
        bloqueMarcas,
        listaGrupos.length ? h('div', {}, h('h3', { text: 'Personas del archivo' }), tablaPersonas) : null),
      h('section', { class: 'seccion' }, h('h2', { text: '3. Opciones' }), opcionesForm,
        h('div', { class: 'acciones-tarjeta' }, botonComprobar)));
  }

  // ---------- 3. comprobación (simulación en el servidor) ----------
  function cuerpo(modo) {
    const filas = filasEfectivas();
    if (!filas.length) throw new Error('No hay ninguna guardia que importar: revisa las personas y las marcas.');
    if (filas.length > MAX_FILAS) throw new Error(`Demasiadas guardias (máximo ${MAX_FILAS}). Divide el cuadrante por meses.`);
    const datosPeticion = {
      modo, origen: est.origen, filas: filas.map(({ userId, fecha, notas }) => ({ userId, fecha, notas })),
      notificar: !!est.notificar
    };
    if (est.sustituir) {
      if (!est.rango.desde || !est.rango.hasta || !est.rango.categorias.length) throw new Error('Indica el rango de fechas y las categorías que se sustituyen.');
      datosPeticion.sustituir = est.rango;
    }
    if (est.autorizar) {
      if (modo === 'aplicar' && !est.motivo.trim()) throw new Error('Indica el motivo de la autorización excepcional.');
      datosPeticion.autorizarExcepcion = true;
      datosPeticion.motivoExcepcion = est.motivo.trim();
    }
    return { datosPeticion, filas };
  }

  async function simular() {
    const version = est.version;
    let peticion;
    try { peticion = cuerpo('simular'); } catch (e) { aviso(e.message, 'error'); return; }
    try {
      const r = await llamar('guardias.importar', peticion.datosPeticion);
      if (version !== est.version) return; // algo cambió mientras se comprobaba
      est.simulacion = r;
      est.enviadas = peticion.filas;
      pintarResultado();
    } catch (e) { aviso(e.message, 'error'); }
  }

  function pista(f, r) {
    const indicado = `${f.marca || ''} ${f.tipoTexto || ''}`;
    if (/\b24\b/.test(indicado) && /17/.test(r.tipo)) return 'El archivo indica 24 h pero el día es laborable: ¿falta registrar un festivo?';
    if (/\b17\b/.test(indicado) && /24/.test(r.tipo)) return 'El archivo indica 17 h pero el día es sábado, domingo o festivo.';
    return '';
  }

  function pintarResultado() {
    const r = est.simulacion;
    const s = r.resumen;
    const importables = s.nuevas + s.autorizadas;
    const filtro = selector([
      { valor: 'todas', texto: `Todas (${s.total})` },
      { valor: 'problemas', texto: `Con problemas (${s.errores + s.avisos})` },
      { valor: 'nuevas', texto: `Nuevas (${importables})` },
      { valor: 'existe', texto: `Ya existían (${s.existentes})` }
    ], s.errores + s.avisos ? 'problemas' : 'todas', { 'aria-label': 'Filtrar resultado' });
    const cuerpoTabla = h('tbody');
    const pintarFilas = () => {
      const filas = r.filas.map((res) => ({ res, env: est.enviadas[res.indice], cruda: est.crudas[est.enviadas[res.indice].i] }))
        .filter(({ res }) => filtro.value === 'todas' ||
          (filtro.value === 'problemas' && (res.estado === 'error' || res.estado === 'aviso')) ||
          (filtro.value === 'nuevas' && (res.estado === 'nueva' || res.estado === 'autorizada')) ||
          (filtro.value === 'existe' && res.estado === 'existe'))
        .sort((a, b) => (a.env.fecha < b.env.fecha ? -1 : a.env.fecha > b.env.fecha ? 1 : nombreDe(a.env.userId).localeCompare(nombreDe(b.env.userId), 'es')));
      cuerpoTabla.replaceChildren(...filas.map(({ res, env, cruda }) => {
        const est2 = ESTADOS[res.estado] || { texto: res.estado, clase: 'etiqueta-neutra' };
        const cb = h('input', { type: 'checkbox', checked: true, 'aria-label': 'Incluir' });
        cb.addEventListener('change', () => { if (!cb.checked) est.excluidas.add(env.i); else est.excluidas.delete(env.i); invalidarConAviso(); });
        const p = pista(cruda, res);
        return h('tr', { class: res.estado === 'error' ? 'fila-error' : res.estado === 'aviso' ? 'fila-aviso' : '' },
          h('td', { class: 'celda-casilla' }, cb),
          h('td', { 'data-etiqueta': 'Fecha', text: fechaLarga(env.fecha, false) }),
          h('td', { 'data-etiqueta': 'Profesional', text: nombreDe(env.userId) }),
          h('td', { 'data-etiqueta': 'Tipo' }, h('span', {}, res.tipo ? [punto(res.color), ' ', res.tipo] : '—')),
          h('td', { 'data-etiqueta': 'Origen', class: 'texto-suave' }, h('span', {}, cruda.ref || '', cruda.marca ? ` · «${cruda.marca}»` : '')),
          h('td', { 'data-etiqueta': 'Resultado', class: 'celda-resultado' },
            h('span', { class: 'etiqueta ' + est2.clase, text: est2.texto }),
            [...res.errores, ...res.avisos].map((m) => h('small', { class: 'bloque mensaje-fila', text: m })),
            p ? h('small', { class: 'bloque aviso-regla', text: p }) : null,
            cruda.duda ? h('small', { class: 'bloque aviso-regla', text: cruda.notas }) : null));
      }));
      if (!filas.length) cuerpoTabla.append(h('tr', {}, h('td', { colspan: 6, class: 'texto-suave', text: 'No hay filas en este filtro.' })));
    };
    filtro.addEventListener('change', pintarFilas);
    pintarFilas();

    const eliminar = r.eliminar.length ? h('details', { class: 'tarjeta', open: r.eliminar.length <= 10 },
      h('summary', {}, h('strong', { text: `Se eliminarán ${r.eliminar.length} guardias que no están en el archivo` })),
      h('ul', { class: 'lista-simple' }, r.eliminar.map((g) => h('li', {},
        `${fechaLarga(g.fecha, false)} · ${g.persona} (${g.categoria}) · ${g.tipo}`,
        g.cambioPendiente ? h('span', { class: 'etiqueta etiqueta-aviso', text: 'permuta pendiente' }) : null,
        g.incidencia ? h('span', { class: 'etiqueta etiqueta-error', text: 'incidencia abierta' }) : null)))) : null;

    const botonImportar = h('button', {
      type: 'button', class: 'boton', disabled: !(importables || r.eliminar.length),
      on: { click: (e) => conCarga(e.currentTarget, aplicar) }
    }, `Importar ${importables} guardia${importables === 1 ? '' : 's'}${r.eliminar.length ? ` y eliminar ${r.eliminar.length}` : ''}`);

    zonaResultado.replaceChildren(h('section', { class: 'seccion' },
      h('h2', { text: '4. Resultado de la comprobación' }),
      h('div', { class: 'resumen-importacion' },
        chip('Nuevas', importables, 'etiqueta-ok'), chip('Ya existían', s.existentes, 'etiqueta-neutra'),
        chip('Requieren autorización', s.avisos, 'etiqueta-aviso'), chip('No válidas', s.errores, 'etiqueta-error'),
        chip('Se eliminarán', s.eliminar, 'etiqueta-info')),
      s.errores ? h('p', { class: 'texto-suave pequeno', text: 'Las guardias no válidas no se importarán: incumplen el reglamento (descansos, límites de horas, exenciones, tipo de día…) o tienen datos erróneos. Corrige el origen (por ejemplo, registra una ampliación de horas o un festivo) y vuelve a comprobar.' }) : null,
      s.avisos ? h('p', { class: 'texto-suave pequeno', text: 'Las que requieren autorización solo se importan si marcas la autorización excepcional e indicas el motivo, y vuelves a comprobar.' }) : null,
      eliminar,
      h('div', { class: 'barra-herramientas' }, filtro, est.excluidas.size
        ? h('button', { type: 'button', class: 'boton boton-secundario', on: { click: (e) => { est.excluidas.clear(); conCarga(e.currentTarget, simular); } } }, `Volver a incluir las ${est.excluidas.size} desmarcadas`)
        : null),
      h('div', { class: 'tabla-envoltura' }, h('table', { class: 'tabla tabla-compacta tabla-importacion' },
        h('thead', {}, h('tr', {}, ['', 'Fecha', 'Profesional', 'Tipo', 'Origen', 'Resultado'].map((t) => h('th', { scope: 'col', text: t })))),
        cuerpoTabla)),
      h('div', { class: 'acciones-tarjeta' }, botonImportar)));
    zonaResultado.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function chip(texto, n, clase) {
    return h('span', { class: `etiqueta ${clase} chip-resumen` }, h('strong', { text: n }), ` ${texto}`);
  }

  function invalidarConAviso() {
    est.simulacion = null;
    est.version++;
    const boton = zonaResultado.querySelector('.acciones-tarjeta .boton');
    if (boton) { boton.disabled = true; boton.textContent = 'Has cambiado la selección: vuelve a comprobar'; }
  }

  // ---------- 4. aplicar ----------
  async function aplicar() {
    if (!est.simulacion) { aviso('Vuelve a comprobar antes de importar.', 'error'); return; }
    let peticion;
    try { peticion = cuerpo('aplicar'); } catch (e) { aviso(e.message, 'error'); return; }
    const s = est.simulacion.resumen;
    const ok = await confirmar('Importar cuadrante',
      `Se crearán ${s.nuevas + s.autorizadas} guardias${s.eliminar ? ` y se eliminarán ${s.eliminar}` : ''}. ` +
      `${s.errores + s.avisos ? `${s.errores + s.avisos} no se importarán. ` : ''}La operación queda registrada en la auditoría.`,
      'Importar');
    if (!ok) return;
    try {
      const r = await llamar('guardias.importar', peticion.datosPeticion);
      const rs = r.resumen;
      est.simulacion = null;
      zonaRevision.replaceChildren();
      entradaPdf.value = '';
      zonaResultado.replaceChildren(h('section', { class: 'seccion' },
        h('article', { class: 'tarjeta confirmacion' },
          icono('calendario', 'icono grande'),
          h('h2', { text: 'Cuadrante importado' }),
          h('p', { text: `${rs.nuevas + rs.autorizadas} guardias creadas · ${rs.eliminar} eliminadas · ${rs.existentes} ya existían · ${rs.errores + rs.avisos} no importadas.` }),
          h('div', { class: 'barra-herramientas centrado' },
            h('a', { href: '#/calendario', class: 'boton', text: 'Ver el calendario' }),
            h('button', { type: 'button', class: 'boton boton-secundario', on: { click: () => ctx.navegar('/importar') } }, 'Importar otro archivo')))));
      aviso('Cuadrante importado.');
    } catch (e) { aviso(e.message, 'error'); }
  }
}
