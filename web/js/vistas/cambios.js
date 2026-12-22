// Permutas de guardia (Instrucción 1-2027, Cap. VI), incidencias y sustituciones.
import { llamar } from '../api.js';
import {
  h, icono, modal, confirmar, campo, selector, conCarga, mensajeError, aviso, fechaISO, fechaLarga, rangoGuardia,
  ahoraLocal, fechaHoraDeIso, punto, conAutorizacion, duracionHoras
} from '../ui.js';

const ESTADOS = {
  pendiente_companero: { texto: 'Esperando al compañero', clase: 'etiqueta-aviso' },
  pendiente_admin: { texto: 'Pendiente de supervisión', clase: 'etiqueta-aviso' },
  aprobado: { texto: 'Aprobada', clase: 'etiqueta-ok' },
  rechazado: { texto: 'Rechazada', clase: 'etiqueta-error' },
  rechazado_companero: { texto: 'Rechazada por el compañero', clase: 'etiqueta-error' },
  cancelado: { texto: 'Cancelada', clase: 'etiqueta-neutra' },
  anulado: { texto: 'Anulada', clase: 'etiqueta-neutra' }
};
const ESTADOS_INCIDENCIA = {
  abierta: { texto: 'Pendiente de cobertura', clase: 'etiqueta-error' },
  cubierta: { texto: 'Cubierta', clase: 'etiqueta-ok' },
  anulada: { texto: 'Cerrada', clase: 'etiqueta-neutra' }
};

export async function render(cont, ctx) {
  const yo = ctx.estado.usuario;
  const admin = ctx.esAdmin();
  const reglas = ctx.estado.datos.reglas || {};
  const zona = h('div', { class: 'lista-secciones' }, h('p', { class: 'texto-suave', text: 'Cargando…' }));

  cont.append(
    h('div', { class: 'titulo-pagina' },
      h('div', {},
        h('h1', { text: 'Permutas e incidencias' }),
        h('p', { class: 'texto-suave', text: reglas.permitirCesiones
          ? 'Propón permutas o cesiones a compañeros de tu categoría. Las acepta el compañero y las aprueba la supervisión.'
          : 'Con el cuadrante definitivo, los cambios se hacen solo por permuta entre profesionales de la misma categoría, sin alterar el cómputo horario. Los acepta el compañero y los aprueba la supervisión.' })),
      h('button', { class: 'boton', type: 'button', on: { click: () => abrirPropuesta(ctx, null, cargar) } }, icono('mas'), ' Proponer permuta')),
    zona);

  async function cargar() {
    let cambios, incidencias;
    try {
      [cambios, incidencias] = await Promise.all([llamar('cambios.listar'), llamar('incidencias.listar')]);
    } catch (e) {
      zona.replaceChildren(h('p', { class: 'error-formulario', text: e.message }));
      return;
    }
    ctx.actualizarPendientes({ cambios, incidencias });
    const paraMi = cambios.filter((c) => c.estado === 'pendiente_companero' && c.destinatario.id === yo.id);
    const paraAprobar = admin ? cambios.filter((c) => c.estado === 'pendiente_admin') : [];
    const mios = cambios.filter((c) => c.solicitante.id === yo.id && (c.estado === 'pendiente_companero' || c.estado === 'pendiente_admin'));
    const usados = new Set([...paraMi, ...paraAprobar, ...mios].map((c) => c.id));
    const historial = cambios.filter((c) => !usados.has(c.id));
    const incAbiertas = incidencias.filter((i) => i.estado === 'abierta');
    const incCerradas = incidencias.filter((i) => i.estado !== 'abierta');

    zona.replaceChildren(...[
      admin ? seccion('Incidencias por cubrir', incAbiertas, 'No hay incidencias pendientes de cobertura.', (i) => tarjetaIncidencia(i, [
        { texto: 'Cerrar sin sustituto', clase: 'boton boton-secundario', fn: () => cerrarIncidencia(i) },
        i.guardia && { texto: 'Buscar sustituto', clase: 'boton', fn: () => abrirSustitucion(ctx, i.guardia, i, cargar) }].filter(Boolean))) : null,
      !admin && incAbiertas.length ? seccion('Mis incidencias comunicadas', incAbiertas, '', (i) => tarjetaIncidencia(i, null)) : null,
      seccion('Esperan tu respuesta', paraMi, 'No tienes propuestas pendientes de responder.', (c) => tarjetaCambio(c, yo, [
        { texto: 'Rechazar', clase: 'boton boton-secundario', fn: () => responder(c, false) },
        { texto: 'Aceptar', clase: 'boton', fn: () => responder(c, true) }])),
      admin ? seccion('Pendientes de supervisión', paraAprobar, 'No hay permutas pendientes de aprobar.', (c) => tarjetaCambio(c, yo,
        c.solicitante.id === yo.id || c.destinatario.id === yo.id ? null : [
          { texto: 'Rechazar', clase: 'boton boton-secundario', fn: () => resolver(c, false) },
          { texto: 'Aprobar', clase: 'boton', fn: () => resolver(c, true) }])) : null,
      seccion('Mis propuestas en curso', mios, 'No tienes propuestas en curso.', (c) => tarjetaCambio(c, yo, [
        { texto: 'Cancelar propuesta', clase: 'boton boton-peligro-suave', fn: () => cancelar(c) }])),
      seccion('Historial de permutas', historial.slice(0, 50), 'Sin movimientos todavía.', (c) => tarjetaCambio(c, yo, null), true),
      incCerradas.length ? seccion('Historial de incidencias', incCerradas.slice(0, 50), '', (i) => tarjetaIncidencia(i, null), true) : null
    ].filter(Boolean));
  }

  function seccion(titulo, lista, vacio, tarjeta, plegada) {
    const cuerpo = lista.length
      ? h('div', { class: 'lista-tarjetas' }, lista.map(tarjeta))
      : h('p', { class: 'texto-suave vacio', text: vacio });
    if (plegada) {
      return h('details', { class: 'seccion' }, h('summary', {}, h('h2', { text: `${titulo} (${lista.length})` })), cuerpo);
    }
    return h('section', { class: 'seccion' }, h('h2', {}, titulo, lista.length ? h('span', { class: 'contador', text: lista.length }) : null), cuerpo);
  }

  async function responder(c, aceptar) {
    const ok = await confirmar(aceptar ? 'Aceptar permuta' : 'Rechazar permuta',
      aceptar ? 'Si aceptas, la permuta pasará a la supervisión para su aprobación final.' : '¿Seguro que quieres rechazar esta propuesta?',
      aceptar ? 'Aceptar' : 'Rechazar', !aceptar);
    if (!ok) return;
    try {
      await llamar('cambios.responder', { id: c.id, aceptar });
      aviso(aceptar ? 'Has aceptado la permuta. Queda pendiente de supervisión.' : 'Propuesta rechazada.');
    } catch (e) { aviso(e.message, 'error'); }
    cargar();
  }

  function resolver(c, aprobar) {
    const comentario = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Opcional' });
    const form = h('form', { class: 'formulario', novalidate: true }, tarjetaCambio(c, yo, null), campo('Comentario para las personas implicadas', comentario));
    form.addEventListener('submit', (e) => e.preventDefault());
    const m = modal({
      titulo: aprobar ? 'Aprobar permuta' : 'Rechazar permuta', contenido: form,
      acciones: [
        { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
        { texto: aprobar ? 'Aprobar y aplicar' : 'Rechazar', clase: aprobar ? 'boton' : 'boton boton-peligro', onClick: (e) => conCarga(e.currentTarget, async () => {
          try {
            const r = await conAutorizacion((extra) => llamar('cambios.resolver', { id: c.id, aprobar, comentario: comentario.value, ...extra }));
            if (r === undefined) return;
            aviso(aprobar ? 'Permuta aprobada: las guardias se han actualizado.' : 'Permuta rechazada.');
            m.cerrar();
          } catch (err) { mensajeError(form, err.message); }
          cargar();
        }) }]
    });
  }

  async function cancelar(c) {
    if (!await confirmar('Cancelar propuesta', '¿Quieres retirar esta propuesta de permuta?', 'Retirar', true)) return;
    try { await llamar('cambios.cancelar', { id: c.id }); aviso('Propuesta cancelada.'); } catch (e) { aviso(e.message, 'error'); }
    cargar();
  }

  async function cerrarIncidencia(i) {
    if (!await confirmar('Cerrar incidencia', 'La guardia seguirá asignada a su titular. Usa esta opción si la incidencia ya no aplica.', 'Cerrar incidencia')) return;
    try { await llamar('incidencias.resolver', { id: i.id, anular: true }); aviso('Incidencia cerrada.'); } catch (e) { aviso(e.message, 'error'); }
    cargar();
  }

  await cargar();
}

function tarjetaGuardia(g, etiqueta) {
  if (!g) return h('div', { class: 'mini-guardia', text: `${etiqueta}: (ya no existe)` });
  return h('div', { class: 'mini-guardia' },
    h('span', { class: 'mini-etiqueta', text: etiqueta }),
    h('span', {}, punto(g.color), ' ', h('strong', { text: g.tipo })),
    h('span', { class: 'texto-suave', text: rangoGuardia(g) }));
}

function botonesTarjeta(acciones) {
  return acciones ? h('footer', { class: 'acciones-tarjeta' }, acciones.map((a) =>
    h('button', { type: 'button', class: a.clase, text: a.texto, on: { click: (e) => conCarga(e.currentTarget, a.fn) } }))) : null;
}

function tarjetaCambio(c, yo, acciones) {
  const est = ESTADOS[c.estado] || { texto: c.estado, clase: 'etiqueta-neutra' };
  const nombre = (p) => (p.id === yo.id ? 'ti' : p.nombre);
  const titulo = c.tipo === 'cesion'
    ? `${c.solicitante.id === yo.id ? 'Cedes' : c.solicitante.nombre + ' cede'} una guardia a ${nombre(c.destinatario)}`
    : `Permuta entre ${c.solicitante.id === yo.id ? 'ti' : c.solicitante.nombre} y ${nombre(c.destinatario)}`;
  return h('article', { class: 'tarjeta tarjeta-cambio' },
    h('header', {},
      h('span', { class: 'etiqueta ' + (c.tipo === 'cesion' ? 'etiqueta-info' : 'etiqueta-primaria'), text: c.tipo === 'cesion' ? 'Cesión' : 'Permuta' }),
      h('span', { class: 'etiqueta ' + est.clase, text: est.texto })),
    h('h3', { text: titulo }),
    h('div', { class: 'guardias-cambio' },
      tarjetaGuardia(c.guardiaOrigen, c.solicitante.id === yo.id ? 'Tu guardia' : `Guardia de ${c.solicitante.nombre}`),
      c.tipo === 'intercambio' ? [h('span', { class: 'flecha', 'aria-hidden': 'true', text: '⇄' }),
        tarjetaGuardia(c.guardiaDestino, c.destinatario.id === yo.id ? 'Tu guardia' : `Guardia de ${c.destinatario.nombre}`)] : null),
    c.motivo ? h('p', { class: 'motivo' }, h('strong', { text: 'Motivo: ' }), c.motivo) : null,
    c.comentario ? h('p', { class: 'motivo' }, h('strong', { text: 'Comentario: ' }), c.comentario) : null,
    h('p', { class: 'texto-suave pequeno', text: `Propuesta el ${fechaHoraDeIso(c.creado)}${c.resueltoEn ? ` · Resuelta el ${fechaHoraDeIso(c.resueltoEn)}` : ''}${c.resueltoPor ? ` por ${c.resueltoPor}` : ''}` }),
    botonesTarjeta(acciones));
}

function tarjetaIncidencia(i, acciones) {
  const est = ESTADOS_INCIDENCIA[i.estado] || { texto: i.estado, clase: 'etiqueta-neutra' };
  return h('article', { class: 'tarjeta tarjeta-cambio' },
    h('header', {},
      h('span', { class: 'etiqueta etiqueta-error', text: 'Incidencia' }),
      h('span', { class: 'etiqueta ' + est.clase, text: est.texto })),
    h('h3', { text: `${i.titular ? i.titular.nombre : '—'} · ${i.causaTexto}` }),
    h('div', { class: 'guardias-cambio' }, tarjetaGuardia(i.guardia, 'Guardia afectada')),
    i.detalle ? h('p', { class: 'motivo' }, h('strong', { text: 'Observaciones: ' }), i.detalle) : null,
    i.sustituto ? h('p', { class: 'motivo' }, h('strong', { text: 'Cubierta por: ' }), i.sustituto.nombre) : null,
    i.comentario ? h('p', { class: 'motivo' }, h('strong', { text: 'Comentario: ' }), i.comentario) : null,
    h('p', { class: 'texto-suave pequeno', text: `Comunicada el ${fechaHoraDeIso(i.creado)}${i.resueltoEn ? ` · Resuelta el ${fechaHoraDeIso(i.resueltoEn)}` : ''}` }),
    botonesTarjeta(acciones));
}

/** Asistente para proponer una permuta (o cesión, si está permitida). */
export async function abrirPropuesta(ctx, guardiaInicial, alTerminar) {
  const yo = ctx.estado.usuario;
  const reglas = ctx.estado.datos.reglas || {};
  const form = h('form', { class: 'formulario', novalidate: true }, h('p', { class: 'texto-suave', text: 'Cargando tus guardias…' }));
  form.addEventListener('submit', (e) => e.preventDefault());
  const m = modal({ titulo: 'Proponer permuta de guardia', contenido: form, ancho: 'ancho' });
  m.fijarAcciones([{ texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() }]);

  let mias, companeros;
  try {
    const hoy = fechaISO(new Date());
    const hasta = fechaISO(new Date(Date.now() + 365 * 864e5));
    [mias, companeros] = await Promise.all([
      llamar('guardias.listar', { desde: hoy, hasta, userId: yo.id }),
      llamar('companeros.listar')
    ]);
  } catch (e) {
    form.replaceChildren(h('p', { class: 'error-formulario', text: e.message }));
    return;
  }
  const ahora = ahoraLocal();
  mias = mias.filter((g) => g.userId === yo.id && g.inicio > ahora && !g.cambioPendiente && !g.provisional && !g.incidencia);
  companeros = companeros.filter((p) => p.categoria === yo.categoria);

  if (!mias.length) {
    form.replaceChildren(h('p', { text: 'No tienes guardias del cuadrante definitivo disponibles para permutar (las provisionales, con incidencia o con una permuta pendiente no se pueden permutar).' }));
    return;
  }
  if (!companeros.length) {
    form.replaceChildren(h('p', { text: 'No hay compañeros activos de tu categoría a los que proponer una permuta.' }));
    return;
  }

  const selMia = selector(mias.map((g) => ({ valor: g.id, texto: `${fechaLarga(g.inicio)} · ${g.tipo}` })), guardiaInicial ? guardiaInicial.id : mias[0].id);
  const radioTipo = (valor, texto, ayuda) => h('label', { class: 'opcion-radio' },
    h('input', { type: 'radio', name: 'tipo-cambio', value: valor, checked: valor === 'intercambio' }),
    h('span', {}, h('strong', { text: texto }), h('small', { text: ayuda })));
  const tipos = reglas.permitirCesiones ? h('fieldset', { class: 'grupo-radio' },
    h('legend', { text: 'Tipo de cambio' }),
    radioTipo('intercambio', 'Permuta', 'Cambias tu guardia por una de tu compañero.'),
    radioTipo('cesion', 'Cesión', 'Tu compañero hace tu guardia sin darte otra a cambio.')) : null;
  const selComp = selector([{ valor: '', texto: 'Selecciona compañero…' }, ...companeros.map((p) => ({ valor: p.id, texto: p.nombre }))], '');
  const selSuya = h('select', { disabled: true }, h('option', { value: '', text: 'Elige primero un compañero' }));
  const ayudaSuya = reglas.permutaMismaDuracion ? 'Solo se muestran guardias de la misma duración que la tuya, para no alterar el cómputo horario.' : undefined;
  const campoSuya = campo('Guardia de tu compañero que harías tú', selSuya, ayudaSuya);
  const motivo = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Opcional: explica el motivo' });

  const tipoActual = () => (tipos ? form.querySelector('input[name=tipo-cambio]:checked').value : 'intercambio');
  const actualizarVisibilidad = () => { campoSuya.hidden = tipoActual() !== 'intercambio'; };
  let peticion = 0;
  const cargarSuyas = async () => {
    const id = selComp.value;
    const n = ++peticion;
    selSuya.disabled = true;
    selSuya.replaceChildren(h('option', { value: '', text: id ? 'Cargando…' : 'Elige primero un compañero' }));
    if (!id) return;
    try {
      const mia = mias.find((g) => g.id === selMia.value);
      let suyas = await llamar('companeros.guardias', { userId: id });
      if (n !== peticion) return;
      if (reglas.permutaMismaDuracion && mia) suyas = suyas.filter((g) => duracionHoras(g) === duracionHoras(mia));
      selSuya.replaceChildren(...(suyas.length
        ? [h('option', { value: '', text: 'Selecciona guardia…' }), ...suyas.map((g) => h('option', { value: g.id, text: `${fechaLarga(g.inicio)} · ${g.tipo}` }))]
        : [h('option', { value: '', text: 'Tu compañero no tiene guardias compatibles' })]));
      selSuya.disabled = !suyas.length;
    } catch (e) { mensajeError(form, e.message); }
  };
  selComp.addEventListener('change', cargarSuyas);
  selMia.addEventListener('change', cargarSuyas);
  if (tipos) tipos.addEventListener('change', actualizarVisibilidad);

  form.replaceChildren(campo('Tu guardia', selMia), tipos, campo('Compañero/a', selComp), campoSuya, campo('Motivo', motivo));
  actualizarVisibilidad();

  m.fijarAcciones([
    { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
    { texto: 'Enviar propuesta', clase: 'boton', onClick: (e) => {
      mensajeError(form, null);
      const tipo = tipoActual();
      if (!selComp.value) return mensajeError(form, 'Elige un compañero.');
      if (tipo === 'intercambio' && !selSuya.value) return mensajeError(form, 'Elige la guardia de tu compañero.');
      conCarga(e.currentTarget, async () => {
        try {
          const r = await llamar('cambios.crear', {
            tipo, guardiaOrigenId: selMia.value, destinatarioId: selComp.value,
            guardiaDestinoId: tipo === 'intercambio' ? selSuya.value : undefined, motivo: motivo.value
          });
          aviso(r.avisos && r.avisos.length
            ? 'Propuesta enviada. Atención: la supervisión tendrá que autorizarla expresamente (' + r.avisos[0] + ')'
            : 'Propuesta enviada. Tu compañero recibirá un correo.', r.avisos && r.avisos.length ? 'info' : 'ok');
          m.cerrar();
          if (alTerminar) alTerminar();
        } catch (err) { mensajeError(form, err.message); }
      });
    } }]);
}

/** Comunicar una incidencia sobrevenida en una guardia propia (Cap. VI). */
export function abrirIncidencia(ctx, g, alTerminar) {
  const causas = ctx.estado.datos.causasIncidencia || {};
  const selCausa = selector(Object.entries(causas).map(([valor, texto]) => ({ valor, texto })), 'it');
  const detalle = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Opcional. No incluyas diagnósticos ni datos de salud.' });
  const form = h('form', { class: 'formulario', novalidate: true },
    h('p', { text: `Guardia del ${fechaLarga(g.inicio)} (${g.tipo}).` }),
    campo('Causa', selCausa, 'La documentación justificativa se entrega por los cauces habituales.'),
    campo('Observaciones', detalle));
  form.addEventListener('submit', (e) => e.preventDefault());
  const m = modal({
    titulo: 'Comunicar incidencia', contenido: form,
    acciones: [
      { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
      { texto: 'Comunicar', clase: 'boton', onClick: (e) => conCarga(e.currentTarget, async () => {
        try {
          await llamar('incidencias.crear', { guardiaId: g.id, causa: selCausa.value, detalle: detalle.value });
          aviso('Incidencia comunicada. La supervisión buscará cobertura.');
          m.cerrar();
          if (alTerminar) alTerminar();
        } catch (err) { mensajeError(form, err.message); }
      }) }]
  });
}

/** Busca sustituto para una guardia (incidencia o reasignación) entre el personal que cumple todas las reglas. */
export async function abrirSustitucion(ctx, g, incidencia, alTerminar) {
  const tipos = ctx.estado.datos.tiposPersonal || {};
  const lista = h('div', { class: 'lista-candidatos' }, h('p', { class: 'texto-suave', text: 'Buscando personal disponible…' }));
  const comentario = incidencia ? h('textarea', { rows: 2, maxlength: 300, placeholder: 'Opcional' }) : null;
  const form = h('form', { class: 'formulario', novalidate: true },
    h('p', { text: `Guardia del ${fechaLarga(g.inicio)} (${g.tipo}${g.persona ? ', ' + g.persona : ''}).` }),
    h('p', { class: 'texto-suave pequeno', text: 'Se muestran solo las personas de la misma categoría que cumplen descansos, límites de horas, exenciones y tipo de día, ordenadas por menor carga (equidad).' }),
    lista, comentario ? campo('Comentario', comentario) : null);
  form.addEventListener('submit', (e) => e.preventDefault());
  const m = modal({ titulo: incidencia ? 'Cubrir incidencia' : 'Buscar sustituto', contenido: form, ancho: 'ancho',
    acciones: [{ texto: 'Cerrar', clase: 'boton boton-secundario', onClick: () => m.cerrar() }] });
  let candidatos;
  try { candidatos = await llamar('guardias.candidatos', { id: g.id }); } catch (e) {
    lista.replaceChildren(h('p', { class: 'error-formulario', text: e.message }));
    return;
  }
  if (!candidatos.length) {
    lista.replaceChildren(h('p', { class: 'aviso-regla', text: 'Nadie de la categoría puede cubrir esta guardia sin incumplir el reglamento.' }));
    return;
  }
  lista.replaceChildren(...candidatos.map((c) => h('div', { class: 'candidato' + (c.avisos.length ? ' con-aviso' : '') },
    h('div', {},
      h('strong', { text: c.nombre }),
      h('small', { class: 'texto-suave', text: `${tipos[c.tipoPersonal] || c.tipoPersonal}${c.centro ? ' · ' + c.centro : ''} · ${c.horasAnio} h${c.limite ? ' de ' + c.limite : ''} este año` }),
      c.avisos.length ? h('small', { class: 'aviso-regla', text: c.avisos.join(' ') }) : null),
    h('button', { type: 'button', class: 'boton boton-pequeno', text: 'Asignar', on: { click: (e) => conCarga(e.currentTarget, async () => {
      try {
        const r = await conAutorizacion((extra) => incidencia
          ? llamar('incidencias.resolver', { id: incidencia.id, sustitutoId: c.id, comentario: comentario ? comentario.value : '', ...extra })
          : llamar('guardias.actualizar', { id: g.id, userId: c.id, fecha: g.fecha, tipoId: g.tipoId, notas: g.notas || '', ...extra }));
        if (r === undefined) return;
        aviso(`Guardia asignada a ${c.nombre}.`);
        m.cerrar();
        if (alTerminar) alTerminar();
      } catch (err) { mensajeError(form, err.message); }
    }) } }))));
}
