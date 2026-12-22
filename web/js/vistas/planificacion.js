// Planificación (administración): periodos de cuadrante, festivos, ampliaciones de horas y exenciones.
import { llamar } from '../api.js';
import { h, icono, modal, confirmar, campo, selector, conCarga, mensajeError, aviso, fechaISO, fechaLarga, fechaHoraDeIso } from '../ui.js';

export async function render(cont, ctx) {
  const zonaPeriodos = h('div', { class: 'lista-tarjetas' });
  const zonaFestivos = h('div', {});
  const zonaLimites = h('div', {});
  const anioActual = new Date().getFullYear();
  const selAnioFest = selector([anioActual, anioActual + 1].map((a) => ({ valor: String(a), texto: String(a) })), String(anioActual), { 'aria-label': 'Año de los festivos' });
  const selAnioLim = selector([anioActual, anioActual + 1].map((a) => ({ valor: String(a), texto: String(a) })), String(anioActual), { 'aria-label': 'Año de límites' });

  cont.append(
    h('div', { class: 'titulo-pagina' }, h('div', {},
      h('h1', { text: 'Planificación' }),
      h('p', { class: 'texto-suave', text: 'Cuadrantes (propuesta antes del 15 de noviembre para febrero–junio y antes del 15 de mayo para julio–enero), festivos, ampliaciones de horas y exenciones.' })),
      h('a', { href: '#/importar', class: 'boton' }, icono('mas'), ' Importar cuadrante (PDF o JSON)')),
    h('section', { class: 'seccion' },
      h('div', { class: 'cabecera-seccion' },
        h('h2', { text: 'Cuadrantes' }),
        h('button', { type: 'button', class: 'boton boton-secundario', on: { click: () => editarPeriodo(null) } }, icono('mas'), ' Nuevo periodo')),
      zonaPeriodos),
    h('section', { class: 'seccion' },
      h('div', { class: 'cabecera-seccion' },
        h('h2', { text: 'Festivos' }),
        h('div', { class: 'barra-herramientas' }, selAnioFest,
          h('button', { type: 'button', class: 'boton boton-secundario', on: { click: (e) => conCarga(e.currentTarget, anadirNacionales) } }, 'Añadir nacionales'),
          h('button', { type: 'button', class: 'boton boton-secundario', on: { click: () => editarFestivo() } }, icono('mas'), ' Festivo'))),
      h('p', { class: 'texto-suave pequeno', text: 'Sábados, domingos y festivos llevan guardia de 24 h (08:00–08:00); el resto de días, de 15:00 a 08:00. Añade los festivos autonómicos y locales.' }),
      zonaFestivos),
    h('section', { class: 'seccion' },
      h('div', { class: 'cabecera-seccion' }, h('h2', { text: 'Ampliaciones de horas y exenciones' }), selAnioLim),
      h('p', { class: 'texto-suave pequeno', text: 'Personal de EAP: máximo 425 h anuales, ampliable voluntariamente hasta 850 h (solicitud anual en noviembre por la plataforma Z). Exención por edad (55 años o más): concedida por Gerencia o Dirección para cada año.' }),
      zonaLimites));

  selAnioFest.addEventListener('change', pintarFestivos);
  selAnioLim.addEventListener('change', cargarLimites);

  async function recargarDatos() {
    await ctx.cargarDatosComunes();
    pintarPeriodos();
    pintarFestivos();
  }

  // ---------- periodos ----------
  function pintarPeriodos() {
    const periodos = ctx.estado.datos.periodos || [];
    const hoy = fechaISO(new Date());
    if (!periodos.length) {
      zonaPeriodos.replaceChildren(h('p', { class: 'texto-suave vacio', text: 'Aún no hay periodos. Crea uno para preparar la propuesta de cuadrante.' }));
      return;
    }
    zonaPeriodos.replaceChildren(...periodos.map((p) => {
      const publicado = p.estado === 'publicado';
      const vencido = !publicado && p.fechaLimite && p.fechaLimite < hoy;
      return h('article', { class: 'tarjeta tarjeta-cambio' },
        h('header', {},
          h('span', { class: 'etiqueta ' + (publicado ? 'etiqueta-ok' : 'etiqueta-info'), text: publicado ? 'Definitivo (publicado)' : 'Borrador (provisional)' }),
          vencido ? h('span', { class: 'etiqueta etiqueta-error', text: 'Fecha límite superada' }) : null),
        h('h3', { text: p.nombre }),
        h('p', { class: 'texto-suave', text: `${fechaLarga(p.desde, false)} → ${fechaLarga(p.hasta, false)}` }),
        p.fechaLimite ? h('p', { class: 'texto-suave pequeno', text: `Propuesta antes del ${fechaLarga(p.fechaLimite, false)}` }) : null,
        publicado && p.publicadoEn ? h('p', { class: 'texto-suave pequeno', text: `Publicado el ${fechaHoraDeIso(p.publicadoEn)}` }) : null,
        h('footer', { class: 'acciones-tarjeta' },
          !publicado ? h('button', { type: 'button', class: 'boton boton-peligro-suave boton-pequeno', text: 'Eliminar', on: { click: () => eliminarPeriodo(p) } }) : null,
          h('button', { type: 'button', class: 'boton boton-secundario boton-pequeno', text: 'Editar', on: { click: () => editarPeriodo(p) } }),
          !publicado ? h('button', { type: 'button', class: 'boton boton-secundario boton-pequeno', text: 'Generar propuesta', on: { click: () => generar(p) } }) : null,
          h('button', { type: 'button', class: publicado ? 'boton boton-secundario boton-pequeno' : 'boton boton-pequeno', text: publicado ? 'Volver a borrador' : 'Publicar definitivo',
            on: { click: (e) => conCarga(e.currentTarget, () => publicar(p, !publicado)) } })));
    }));
  }

  function editarPeriodo(p) {
    const nombre = h('input', { type: 'text', maxlength: 80, required: true, value: p ? p.nombre : '' });
    const desde = h('input', { type: 'date', required: true, value: p ? p.desde : '' });
    const hasta = h('input', { type: 'date', required: true, value: p ? p.hasta : '' });
    const limite = h('input', { type: 'date', value: p ? p.fechaLimite : '' });
    const form = h('form', { class: 'formulario rejilla-formulario', novalidate: true },
      h('div', { class: 'campo-ancho' }, campo('Nombre', nombre)), campo('Desde', desde), campo('Hasta', hasta),
      h('div', { class: 'campo-ancho' }, campo('Fecha límite de la propuesta', limite, 'Por ejemplo, 15 de noviembre para febrero–junio o 15 de mayo para julio–enero.')));
    form.addEventListener('submit', (e) => e.preventDefault());
    const m = modal({ titulo: p ? 'Editar periodo' : 'Nuevo periodo', contenido: form, ancho: 'ancho', acciones: [
      { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
      { texto: 'Guardar', clase: 'boton', onClick: (e) => conCarga(e.currentTarget, async () => {
        try {
          await llamar('periodos.guardar', { id: p ? p.id : undefined, nombre: nombre.value, desde: desde.value, hasta: hasta.value, fechaLimite: limite.value || undefined });
          aviso('Periodo guardado.'); m.cerrar(); recargarDatos();
        } catch (err) { mensajeError(form, err.message); }
      }) }] });
  }

  async function eliminarPeriodo(p) {
    if (!await confirmar('Eliminar periodo', `¿Eliminar «${p.nombre}»? Las guardias ya asignadas no se borran.`, 'Eliminar', true)) return;
    try { await llamar('periodos.eliminar', { id: p.id }); aviso('Periodo eliminado.'); recargarDatos(); } catch (e) { aviso(e.message, 'error'); }
  }

  async function publicar(p, publicarlo) {
    const ok = await confirmar(publicarlo ? 'Publicar cuadrante definitivo' : 'Volver a borrador',
      publicarlo ? `Se notificará a todo el personal por correo. Desde ese momento los cambios solo podrán hacerse mediante permuta.` : 'Las guardias del periodo volverán a mostrarse como provisionales y no se podrán permutar.',
      publicarlo ? 'Publicar' : 'Volver a borrador');
    if (!ok) return;
    try {
      const r = await llamar('periodos.publicar', { id: p.id, publicar: publicarlo });
      if (publicarlo && !r.correoEnviado) aviso('Cuadrante publicado, pero no se ha podido avisar a todo el personal por correo.', 'error');
      else aviso(publicarlo ? 'Cuadrante publicado y notificado.' : 'Periodo en borrador.');
      recargarDatos();
    } catch (e) { aviso(e.message, 'error'); }
  }

  function generar(p) {
    const casillas = ctx.estado.datos.categorias.map((c) => {
      const cb = h('input', { type: 'checkbox', value: c, checked: true });
      return { c, cb, nodo: h('label', { class: 'casilla' }, cb, ' ', c) };
    });
    const resultado = h('div', {});
    const form = h('form', { class: 'formulario', novalidate: true },
      h('p', { text: 'Para cada día sin guardia de la categoría, se asigna a la persona que cumple todas las reglas (descansos, límites, exenciones, tipo de día y coincidencias de EAP) y lleva menos carga. Las guardias ya asignadas no se tocan.' }),
      h('fieldset', { class: 'grupo-casillas' }, h('legend', { text: 'Categorías' }), casillas.map((x) => x.nodo)),
      resultado);
    form.addEventListener('submit', (e) => e.preventDefault());
    const m = modal({ titulo: `Generar propuesta: ${p.nombre}`, contenido: form, ancho: 'ancho', acciones: [
      { texto: 'Cerrar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
      { texto: 'Generar', clase: 'boton', onClick: (e) => conCarga(e.currentTarget, async () => {
        mensajeError(form, null);
        try {
          const r = await llamar('periodos.autocompletar', { id: p.id, categorias: casillas.filter((x) => x.cb.checked).map((x) => x.c) });
          resultado.replaceChildren(
            h('p', { class: 'confirmacion-texto', text: `Se han creado ${r.creadas} guardias.` }),
            r.totalSinCubrir ? h('details', {}, h('summary', { text: `${r.totalSinCubrir} turnos sin cubrir por falta de personal disponible` }),
              h('ul', {}, r.sinCubrir.map((x) => h('li', { text: x })))) : h('p', { text: 'Todos los turnos quedan cubiertos.' }));
        } catch (err) { mensajeError(form, err.message); }
      }) }] });
  }

  // ---------- festivos ----------
  function pintarFestivos() {
    const anio = selAnioFest.value;
    const lista = (ctx.estado.datos.festivos || []).filter((f) => f.fecha.startsWith(anio));
    zonaFestivos.replaceChildren(lista.length
      ? h('ul', { class: 'lista-festivos' }, lista.map((f) => h('li', {},
        h('span', {}, h('strong', { text: fechaLarga(f.fecha, false) }), ' · ', f.nombre),
        h('span', {},
          h('button', { type: 'button', class: 'boton boton-secundario boton-pequeno', text: 'Editar', on: { click: () => editarFestivo(f) } }), ' ',
          h('button', { type: 'button', class: 'boton boton-peligro-suave boton-pequeno', text: 'Quitar', 'aria-label': `Quitar ${f.nombre}`, on: { click: () => quitarFestivo(f) } })))))
      : h('p', { class: 'texto-suave vacio', text: `No hay festivos registrados en ${anio}.` }));
  }

  function editarFestivo(f) {
    const fecha = h('input', { type: 'date', required: true, value: f ? f.fecha : '', disabled: !!f });
    const nombre = h('input', { type: 'text', maxlength: 80, required: true, value: f ? f.nombre : '' });
    const form = h('form', { class: 'formulario', novalidate: true }, campo('Fecha', fecha), campo('Nombre', nombre, 'Ej.: San José, Fiestas patronales…'));
    form.addEventListener('submit', (e) => e.preventDefault());
    const m = modal({ titulo: f ? 'Editar festivo' : 'Nuevo festivo', contenido: form, acciones: [
      { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
      { texto: 'Guardar', clase: 'boton', onClick: (e) => conCarga(e.currentTarget, async () => {
        try { await llamar('festivos.guardar', { fecha: fecha.value, nombre: nombre.value }); aviso('Festivo guardado.'); m.cerrar(); recargarDatos(); } catch (err) { mensajeError(form, err.message); }
      }) }] });
  }

  async function quitarFestivo(f) {
    if (!await confirmar('Quitar festivo', `¿Quitar «${f.nombre}» (${fechaLarga(f.fecha, false)})? Las guardias existentes no cambian.`, 'Quitar', true)) return;
    try { await llamar('festivos.eliminar', { fecha: f.fecha }); aviso('Festivo quitado.'); recargarDatos(); } catch (e) { aviso(e.message, 'error'); }
  }

  async function anadirNacionales() {
    try {
      const r = await llamar('festivos.nacionales', { anio: Number(selAnioFest.value) });
      aviso(r.anadidos ? `Añadidos ${r.anadidos} festivos nacionales.` : 'Los festivos nacionales ya estaban registrados.');
      recargarDatos();
    } catch (e) { aviso(e.message, 'error'); }
  }

  // ---------- límites y exenciones ----------
  async function cargarLimites() {
    zonaLimites.replaceChildren(h('p', { class: 'texto-suave', text: 'Cargando…' }));
    try {
      const [personal, limites] = await Promise.all([llamar('usuarios.listar'), llamar('limites.listar', { anio: selAnioLim.value })]);
      const porId = Object.fromEntries(limites.map((l) => [l.userId, l]));
      const R = ctx.estado.datos.reglas || {};
      const filas = personal.filter((u) => u.activo && u.tipoPersonal !== 'ninguno');
      zonaLimites.replaceChildren(h('div', { class: 'tabla-envoltura' }, h('table', { class: 'tabla' },
        h('thead', {}, h('tr', {}, ['Profesional', 'Tipo', 'Límite anual', 'Exención', 'Nota', ''].map((t) => h('th', { scope: 'col', text: t })))),
        h('tbody', {}, filas.map((u) => {
          const l = porId[u.id] || {};
          const esEap = u.tipoPersonal === 'eap';
          const horas = h('input', { type: 'number', min: R.limiteEap || 425, max: R.limiteEapAmpliado || 850, step: 1, value: l.horasMax ? String(l.horasMax) : '',
            placeholder: esEap ? String(R.limiteEap || 425) : '—', disabled: !esEap, 'aria-label': `Límite anual de ${u.nombre}`, class: 'entrada-corta' });
          const exento = h('input', { type: 'checkbox', checked: !!l.exento, 'aria-label': `Exención de ${u.nombre}` });
          const nota = h('input', { type: 'text', maxlength: 200, value: l.nota || '', 'aria-label': `Nota de ${u.nombre}` });
          return h('tr', {},
            h('td', { 'data-etiqueta': 'Profesional' }, h('strong', { text: `${u.apellidos ? u.apellidos + ', ' : ''}${u.nombre}` }), h('small', { class: 'texto-suave bloque', text: u.categoria })),
            h('td', { 'data-etiqueta': 'Tipo', text: (ctx.estado.datos.tiposPersonal || {})[u.tipoPersonal] || u.tipoPersonal }),
            h('td', { 'data-etiqueta': 'Límite anual' }, esEap ? horas : h('span', { class: 'texto-suave', text: u.tipoPersonal === 'ac' ? `${R.limiteAcAnual || 2297} h` : 'Unidad Docente' })),
            h('td', { 'data-etiqueta': 'Exención' }, h('label', { class: 'casilla' }, exento, ' Exento')),
            h('td', { 'data-etiqueta': 'Nota' }, nota),
            h('td', { class: 'celda-acciones' }, h('button', { type: 'button', class: 'boton boton-secundario boton-pequeno', text: 'Guardar', on: { click: (e) => conCarga(e.currentTarget, async () => {
              try {
                await llamar('limites.guardar', { userId: u.id, anio: selAnioLim.value, horasMax: esEap && horas.value ? Number(horas.value) : undefined, exento: exento.checked, nota: nota.value });
                aviso('Guardado.');
              } catch (err) { aviso(err.message, 'error'); }
            }) } })));
        })))));
    } catch (e) { zonaLimites.replaceChildren(h('p', { class: 'error-formulario', text: e.message })); }
  }

  pintarPeriodos();
  pintarFestivos();
  await cargarLimites();
}
