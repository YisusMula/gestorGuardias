// Calendario de guardias (FullCalendar) + alta/edición para administración.
import { llamar } from '../api.js';
import { h, icono, modal, confirmar, campo, selector, conCarga, mensajeError, aviso, fechaISO, aFecha, fechaLarga, rangoGuardia, ahoraLocal, punto } from '../ui.js';
import { abrirPropuesta } from './cambios.js';

const ES_MOVIL = () => window.matchMedia('(max-width: 720px)').matches;

export async function render(cont, ctx) {
  const admin = ctx.esAdmin();
  const yo = ctx.estado.usuario;
  const filtros = { categoria: '', userId: '' };
  let personal = [];

  const resumen = h('section', { class: 'resumen', 'aria-live': 'polite' });
  const barra = h('div', { class: 'barra-herramientas' });
  const zonaCal = h('div', { class: 'calendario-envoltura' });
  const leyenda = h('div', { class: 'leyenda' });

  cont.append(
    h('div', { class: 'titulo-pagina' },
      h('div', {},
        h('h1', { text: admin ? 'Calendario de guardias' : 'Mis guardias' }),
        h('p', { class: 'texto-suave', text: admin ? 'Pulsa un día para añadir una guardia o una guardia para ver sus detalles.' : 'Pulsa una guardia para ver los detalles o proponer un cambio.' })),
      admin ? h('button', { class: 'boton', type: 'button', on: { click: () => abrirEdicion(null, fechaISO(new Date())) } }, icono('mas'), ' Nueva guardia') : null),
    resumen, barra, zonaCal, leyenda);

  // Leyenda de tipos
  for (const t of ctx.estado.datos.tipos.filter((x) => x.activo)) {
    leyenda.append(h('span', { class: 'leyenda-elemento' }, punto(t.color), t.nombre));
  }

  if (admin) {
    try { personal = await llamar('companeros.listar'); } catch { personal = []; }
    personal = [{ id: yo.id, nombre: `${yo.nombre} ${yo.apellidos}`.trim(), categoria: yo.categoria }, ...personal]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const selCat = selector([{ valor: '', texto: 'Todas las categorías' }, ...ctx.estado.datos.categorias.map((c) => ({ valor: c, texto: c }))], '', { 'aria-label': 'Filtrar por categoría' });
    const selPersona = selector([], '', { 'aria-label': 'Filtrar por persona' });
    const rellenarPersonas = () => {
      const lista = personal.filter((p) => !filtros.categoria || p.categoria === filtros.categoria);
      selPersona.replaceChildren(h('option', { value: '', text: 'Todas las personas' }),
        ...lista.map((p) => h('option', { value: p.id, text: p.nombre })));
      selPersona.value = lista.some((p) => p.id === filtros.userId) ? filtros.userId : '';
      filtros.userId = selPersona.value;
    };
    rellenarPersonas();
    selCat.addEventListener('change', () => { filtros.categoria = selCat.value; rellenarPersonas(); cal.refetchEvents(); });
    selPersona.addEventListener('change', () => { filtros.userId = selPersona.value; cal.refetchEvents(); });
    barra.append(selCat, selPersona);
  }

  const cal = new window.FullCalendar.Calendar(zonaCal, {
    locale: 'es',
    firstDay: 1,
    initialView: ES_MOVIL() ? 'listMonth' : 'dayGridMonth',
    headerToolbar: ES_MOVIL()
      ? { left: 'prev', center: 'title', right: 'next' }
      : { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,listMonth' },
    footerToolbar: ES_MOVIL() ? { left: 'today', right: 'listMonth,dayGridMonth' } : false,
    buttonText: { today: 'Hoy', month: 'Mes', week: 'Semana', list: 'Lista' },
    height: 'auto',
    dayMaxEvents: 4,
    views: { dayGridMonth: { displayEventTime: !admin } },
    nextDayThreshold: '09:00',
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    noEventsContent: 'No hay guardias en este periodo',
    events: (info, ok, fallo) => {
      const fin = new Date(info.end); fin.setDate(fin.getDate() - 1);
      const datos = { desde: fechaISO(info.start), hasta: fechaISO(fin) };
      if (admin && filtros.userId) datos.userId = filtros.userId;
      if (admin && filtros.categoria) datos.categoria = filtros.categoria;
      llamar('guardias.listar', datos).then((guardias) => {
        ok(guardias.map((g) => ({
          id: g.id,
          title: admin ? `${g.persona} · ${g.tipo}` : g.tipo,
          start: g.inicio,
          end: g.fin,
          backgroundColor: g.color,
          borderColor: g.color,
          classNames: g.cambioPendiente ? ['evento-pendiente'] : [],
          extendedProps: { guardia: g }
        })));
      }).catch((e) => { aviso(e.message, 'error'); fallo(e); });
    },
    eventClick: (info) => { info.jsEvent.preventDefault(); verDetalle(info.event.extendedProps.guardia); },
    dateClick: admin ? (info) => abrirEdicion(null, info.dateStr.slice(0, 10)) : undefined,
    eventDidMount: (info) => {
      const g = info.event.extendedProps.guardia;
      info.el.setAttribute('title', `${g.persona} · ${g.tipo} · ${rangoGuardia(g)}${g.cambioPendiente ? ' · cambio pendiente' : ''}`);
    }
  });
  cal.render();

  const alRedimensionar = () => {
    const vista = cal.view.type;
    if (ES_MOVIL() && vista === 'dayGridMonth') cal.changeView('listMonth');
  };
  window.addEventListener('resize', alRedimensionar);

  cargarResumen();

  async function cargarResumen() {
    try {
      const hoy = fechaISO(new Date());
      const hasta = fechaISO(new Date(Date.now() + 120 * 864e5));
      const datos = { desde: hoy, hasta };
      if (admin) datos.userId = yo.id;
      const mias = (await llamar('guardias.listar', datos)).filter((g) => g.fin > ahoraLocal());
      resumen.replaceChildren();
      if (!mias.length) {
        resumen.append(h('div', { class: 'tarjeta resumen-tarjeta' },
          h('span', { class: 'resumen-etiqueta', text: 'Próxima guardia' }),
          h('strong', { text: 'No tienes guardias en los próximos meses' })));
        return;
      }
      const prox = mias[0];
      const mesActual = hoy.slice(0, 7);
      resumen.append(
        h('div', { class: 'tarjeta resumen-tarjeta destacada' },
          h('span', { class: 'resumen-etiqueta', text: prox.inicio <= ahoraLocal() ? 'De guardia ahora' : 'Próxima guardia' }),
          h('strong', { text: fechaLarga(prox.inicio) }),
          h('span', { class: 'texto-suave' }, punto(prox.color), ` ${prox.tipo} · hasta ${fechaLarga(prox.fin)}`)),
        h('div', { class: 'tarjeta resumen-tarjeta' },
          h('span', { class: 'resumen-etiqueta', text: 'Este mes' }),
          h('strong', { text: `${mias.filter((g) => g.fecha.startsWith(mesActual)).length} guardias pendientes` }),
          h('span', { class: 'texto-suave', text: `${mias.length} en los próximos 4 meses` })));
    } catch { /* sin datos */ }
  }

  function refrescar() {
    cal.refetchEvents();
    cargarResumen();
    ctx.actualizarPendientes();
  }

  function verDetalle(g) {
    const propia = g.userId === yo.id;
    const futura = g.inicio > ahoraLocal();
    const contenido = h('dl', { class: 'detalle' },
      h('dt', { text: 'Profesional' }), h('dd', { text: `${g.persona} (${g.categoria})` }),
      h('dt', { text: 'Tipo' }), h('dd', {}, punto(g.color), ' ', g.tipo),
      h('dt', { text: 'Inicio' }), h('dd', { text: fechaLarga(g.inicio) }),
      h('dt', { text: 'Fin' }), h('dd', { text: fechaLarga(g.fin) }),
      g.notas ? [h('dt', { text: 'Notas' }), h('dd', { class: 'texto-preformateado', text: g.notas })] : null,
      g.cambioPendiente ? [h('dt', { text: 'Estado' }), h('dd', {}, h('span', { class: 'etiqueta etiqueta-aviso', text: 'Cambio pendiente' }))] : null);

    const acciones = [];
    if (admin) {
      acciones.push({ texto: 'Eliminar', clase: 'boton boton-peligro-suave', onClick: async () => {
        if (!await confirmar('Eliminar guardia', `¿Eliminar la guardia de ${g.persona} del ${fechaLarga(g.inicio)}? Las propuestas de cambio pendientes se anularán.`, 'Eliminar', true)) return;
        try { await llamar('guardias.eliminar', { id: g.id }); aviso('Guardia eliminada.'); refrescar(); } catch (e) { aviso(e.message, 'error'); }
      } });
      acciones.push({ texto: 'Editar', clase: 'boton boton-secundario', onClick: () => abrirEdicion(g) });
    }
    if (propia && futura && !g.cambioPendiente) {
      acciones.push({ texto: 'Proponer cambio', clase: 'boton', onClick: () => { m.cerrar(); abrirPropuesta(ctx, g, refrescar); } });
    }
    if (!acciones.length) acciones.push({ texto: 'Cerrar', clase: 'boton boton-secundario', onClick: () => m.cerrar() });
    const m = modal({ titulo: 'Detalle de la guardia', contenido, acciones });
  }

  function abrirEdicion(g, fechaInicial) {
    const tipos = ctx.estado.datos.tipos.filter((t) => t.activo || (g && t.id === g.tipoId));
    const selPersona = selector([{ valor: '', texto: 'Selecciona…' }, ...personal.map((p) => ({ valor: p.id, texto: `${p.nombre} — ${p.categoria}` }))],
      g ? g.userId : filtros.userId, { required: true });
    const selTipo = h('select', { required: true });
    const inFecha = h('input', { type: 'date', required: true, value: g ? g.fecha : fechaInicial });
    const inNotas = h('textarea', { rows: 2, maxlength: 500, value: g ? g.notas : '', placeholder: 'Opcional' });
    const horario = h('p', { class: 'texto-suave horario' });

    const rellenarTipos = () => {
      const p = personal.find((x) => x.id === selPersona.value);
      const validos = tipos.filter((t) => !p || !t.categorias.length || t.categorias.includes(p.categoria));
      const previo = selTipo.value || (g && g.tipoId);
      selTipo.replaceChildren(...validos.map((t) => h('option', { value: t.id, text: `${t.nombre} (${t.horaInicio}, ${t.duracionHoras} h)` })));
      if (validos.some((t) => t.id === previo)) selTipo.value = previo;
      mostrarHorario();
    };
    const mostrarHorario = () => {
      const t = tipos.find((x) => x.id === selTipo.value);
      if (!t || !inFecha.value) { horario.textContent = ''; return; }
      const ini = aFecha(`${inFecha.value}T${t.horaInicio}`);
      const fin = new Date(ini.getTime() + t.duracionHoras * 36e5);
      const p = (n) => String(n).padStart(2, '0');
      horario.textContent = `Horario: ${fechaLarga(`${inFecha.value}T${t.horaInicio}`)} → ${fechaLarga(`${fechaISO(fin)}T${p(fin.getHours())}:${p(fin.getMinutes())}`)}`;
    };
    selPersona.addEventListener('change', rellenarTipos);
    selTipo.addEventListener('change', mostrarHorario);
    inFecha.addEventListener('change', mostrarHorario);
    rellenarTipos();

    const form = h('form', { class: 'formulario', id: 'form-guardia', novalidate: true },
      campo('Profesional', selPersona), campo('Fecha de inicio', inFecha), campo('Tipo de guardia', selTipo), horario, campo('Notas', inNotas));

    const guardar = async (otra, boton) => {
      mensajeError(form, null);
      if (!selPersona.value || !selTipo.value || !inFecha.value) return mensajeError(form, 'Completa profesional, fecha y tipo.');
      await conCarga(boton, async () => {
        try {
          const datos = { userId: selPersona.value, fecha: inFecha.value, tipoId: selTipo.value, notas: inNotas.value };
          if (g) await llamar('guardias.actualizar', { id: g.id, ...datos });
          else await llamar('guardias.crear', datos);
          aviso(g ? 'Guardia actualizada.' : 'Guardia creada.');
          refrescar();
          if (otra) {
            const d = aFecha(inFecha.value); d.setDate(d.getDate() + 1);
            inFecha.value = fechaISO(d); inNotas.value = ''; mostrarHorario(); selPersona.focus();
          } else m.cerrar();
        } catch (e) { mensajeError(form, e.message); }
      });
    };
    form.addEventListener('submit', (e) => e.preventDefault());

    const m = modal({ titulo: g ? 'Editar guardia' : 'Nueva guardia', contenido: form });
    const acciones = [{ texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() }];
    if (!g) acciones.push({ texto: 'Guardar y añadir otra', clase: 'boton boton-secundario', onClick: (e) => guardar(true, e.currentTarget) });
    acciones.push({ texto: 'Guardar', clase: 'boton', onClick: (e) => guardar(false, e.currentTarget) });
    m.fijarAcciones(acciones);
    if (g && g.cambioPendiente) mensajeError(form, 'Aviso: esta guardia tiene un cambio pendiente. Si cambias la persona, fecha o tipo, la propuesta se anulará.');
  }

  return () => {
    window.removeEventListener('resize', alRedimensionar);
    cal.destroy();
  };
}
