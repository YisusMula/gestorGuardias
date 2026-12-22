// Ajustes del superadministrador: tipos de guardia y auditoría.
import { llamar } from '../api.js';
import { h, icono, modal, confirmar, campo, selector, conCarga, mensajeError, aviso, fechaHoraDeIso, punto } from '../ui.js';

const DIAS = { laborable: 'Solo días laborables', festivo: 'Solo sábados, domingos y festivos', todos: 'Cualquier día' };
const ACCIONES_AUDITORIA = {
  login: 'Inicio de sesión', login_fallido: 'Inicio de sesión fallido', password_cambiada: 'Contraseña cambiada',
  password_restablecida: 'Contraseña restablecida', cuenta_activada: 'Cuenta activada', recuperacion_solicitada: 'Recuperación solicitada',
  usuario_creado: 'Alta de persona', usuario_actualizado: 'Persona modificada', invitacion_reenviada: 'Invitación reenviada',
  guardia_creada: 'Guardia creada', guardia_actualizada: 'Guardia modificada', guardia_eliminada: 'Guardia eliminada',
  cambio_propuesto: 'Cambio propuesto', cambio_aceptado_companero: 'Cambio aceptado (compañero)',
  cambio_rechazado_companero: 'Cambio rechazado (compañero)', cambio_aprobado: 'Cambio aprobado', cambio_rechazado: 'Cambio rechazado',
  cambio_cancelado: 'Cambio cancelado', cambio_anulado: 'Cambio anulado', tipo_creado: 'Tipo creado', tipo_actualizado: 'Tipo modificado',
  tipo_eliminado: 'Tipo eliminado', excepcion_autorizada: 'Excepción autorizada', guardias_importadas: 'Cuadrante importado',
  festivo_guardado: 'Festivo guardado', festivo_eliminado: 'Festivo eliminado', festivos_nacionales: 'Festivos nacionales añadidos',
  limite_guardado: 'Límite o exención guardados', periodo_creado: 'Periodo creado', periodo_actualizado: 'Periodo modificado',
  periodo_eliminado: 'Periodo eliminado', periodo_publicado: 'Cuadrante publicado', periodo_despublicado: 'Cuadrante devuelto a borrador',
  periodo_autocompletado: 'Propuesta generada', incidencia_comunicada: 'Incidencia comunicada', incidencia_resuelta: 'Incidencia resuelta', correo_fallido: 'Error al enviar correo', instalacion: 'Instalación'
};

export async function render(cont, ctx) {
  const zonaTipos = h('div', { class: 'lista-tarjetas' });
  const zonaAuditoria = h('div', { class: 'tabla-envoltura' }, h('p', { class: 'texto-suave', text: 'Cargando…' }));
  const filtroAud = h('input', { type: 'search', placeholder: 'Filtrar por usuario o acción', 'aria-label': 'Filtrar auditoría' });
  let auditoria = [];

  cont.append(
    h('div', { class: 'titulo-pagina' }, h('div', {},
      h('h1', { text: 'Ajustes' }),
      h('p', { class: 'texto-suave', text: 'Configuración reservada al superadministrador.' }))),
    h('section', { class: 'seccion' },
      h('div', { class: 'cabecera-seccion' },
        h('h2', { text: 'Tipos de guardia' }),
        h('button', { type: 'button', class: 'boton boton-secundario', on: { click: () => editarTipo(null) } }, icono('mas'), ' Nuevo tipo')),
      zonaTipos),
    h('section', { class: 'seccion' },
      h('div', { class: 'cabecera-seccion' }, h('h2', { text: 'Auditoría (últimos 500 registros)' })),
      h('div', { class: 'barra-herramientas' }, h('div', { class: 'buscador' }, icono('buscar'), filtroAud)),
      zonaAuditoria));

  filtroAud.addEventListener('input', pintarAuditoria);

  function pintarTipos() {
    const tipos = ctx.estado.datos.tipos;
    zonaTipos.replaceChildren(...tipos.map((t) => h('article', { class: 'tarjeta tarjeta-tipo' + (t.activo ? '' : ' inactivo') },
      h('div', {}, h('h3', {}, punto(t.color), ' ', t.nombre),
        h('p', { class: 'texto-suave', text: `Inicio ${t.horaInicio} · ${t.duracionHoras} h · ${DIAS[t.dias]} · ${t.categorias.length ? t.categorias.join(', ') : 'Todas las categorías'}${t.activo ? '' : ' · Desactivado'}` })),
      h('button', { type: 'button', class: 'boton boton-secundario boton-pequeno', text: 'Editar', on: { click: () => editarTipo(t) } }))));
  }

  async function recargarTipos() {
    await ctx.cargarDatosComunes();
    pintarTipos();
  }

  function editarTipo(t) {
    const nombre = h('input', { type: 'text', maxlength: 40, required: true, value: t ? t.nombre : '' });
    const hora = h('input', { type: 'time', required: true, value: t ? t.horaInicio : '08:00' });
    const duracion = h('input', { type: 'number', min: 1, max: 48, step: 0.5, required: true, value: t ? String(t.duracionHoras) : '12' });
    const dias = selector(Object.entries(DIAS).map(([valor, texto]) => ({ valor, texto })), t ? t.dias : 'todos');
    const color = h('input', { type: 'color', value: t ? t.color : '#0f766e' });
    const activo = h('input', { type: 'checkbox', checked: t ? t.activo : true });
    const casillas = ctx.estado.datos.categorias.map((c) => {
      const cb = h('input', { type: 'checkbox', value: c, checked: t ? t.categorias.includes(c) : false });
      return { c, cb, nodo: h('label', { class: 'casilla' }, cb, ' ', c) };
    });
    const form = h('form', { class: 'formulario rejilla-formulario', novalidate: true },
      campo('Nombre', nombre), campo('Color', color),
      campo('Hora de inicio', hora), campo('Duración (horas)', duracion),
      h('div', { class: 'campo-ancho' }, campo('Días en que se puede asignar', dias, 'Según el Cap. II de la Instrucción: 17 h en laborables y 24 h en sábados, domingos y festivos.')),
      h('fieldset', { class: 'grupo-casillas campo-ancho' }, h('legend', { text: 'Categorías que pueden hacerla (ninguna = todas)' }), casillas.map((x) => x.nodo)),
      h('label', { class: 'casilla campo-ancho' }, activo, ' Activo (los desactivados no se pueden asignar a nuevas guardias)'));
    form.addEventListener('submit', (e) => e.preventDefault());

    const acciones = [{ texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() }];
    if (t) acciones.unshift({ texto: 'Eliminar', clase: 'boton boton-peligro-suave', onClick: async () => {
      if (!await confirmar('Eliminar tipo', `¿Eliminar «${t.nombre}»? Solo es posible si no hay guardias de este tipo.`, 'Eliminar', true)) return;
      try { await llamar('tipos.eliminar', { id: t.id }); aviso('Tipo eliminado.'); recargarTipos(); } catch (e) { aviso(e.message, 'error'); }
    } });
    acciones.push({ texto: 'Guardar', clase: 'boton', onClick: (e) => conCarga(e.currentTarget, async () => {
      mensajeError(form, null);
      try {
        await llamar('tipos.guardar', {
          id: t ? t.id : undefined, nombre: nombre.value, horaInicio: hora.value, dias: dias.value, duracionHoras: Number(duracion.value),
          color: color.value, categorias: casillas.filter((x) => x.cb.checked).map((x) => x.c), activo: activo.checked
        });
        aviso('Tipo guardado.');
        m.cerrar();
        recargarTipos();
      } catch (er) { mensajeError(form, er.message); }
    }) });
    const m = modal({ titulo: t ? 'Editar tipo de guardia' : 'Nuevo tipo de guardia', contenido: form, acciones, ancho: 'ancho' });
  }

  function pintarAuditoria() {
    const q = filtroAud.value.trim().toLowerCase();
    const filas = auditoria.filter((a) => !q || `${a.usuario} ${a.accion} ${ACCIONES_AUDITORIA[a.accion] || ''} ${a.detalle}`.toLowerCase().includes(q)).slice(0, 200);
    zonaAuditoria.replaceChildren(h('table', { class: 'tabla tabla-compacta' },
      h('thead', {}, h('tr', {}, ['Fecha', 'Usuario', 'Acción', 'Detalle'].map((x) => h('th', { scope: 'col', text: x })))),
      h('tbody', {}, filas.map((a) => h('tr', {},
        h('td', { 'data-etiqueta': 'Fecha', text: fechaHoraDeIso(a.fecha) }),
        h('td', { 'data-etiqueta': 'Usuario', text: a.usuario || '—' }),
        h('td', { 'data-etiqueta': 'Acción', text: ACCIONES_AUDITORIA[a.accion] || a.accion }),
        h('td', { 'data-etiqueta': 'Detalle', class: 'celda-detalle', text: a.detalle }))))));
  }

  pintarTipos();
  try {
    auditoria = await llamar('auditoria.listar');
    pintarAuditoria();
  } catch (e) { zonaAuditoria.replaceChildren(h('p', { class: 'error-formulario', text: e.message })); }
}
