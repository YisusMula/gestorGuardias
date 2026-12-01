// Propuestas de cambio de guardia: crear, responder, aprobar y consultar historial.
import { llamar } from '../api.js';
import { h, icono, modal, confirmar, campo, selector, conCarga, mensajeError, aviso, fechaISO, fechaLarga, rangoGuardia, ahoraLocal, fechaHoraDeIso, punto } from '../ui.js';

const ESTADOS = {
  pendiente_companero: { texto: 'Esperando al compañero', clase: 'etiqueta-aviso' },
  pendiente_admin: { texto: 'Pendiente de aprobación', clase: 'etiqueta-aviso' },
  aprobado: { texto: 'Aprobado', clase: 'etiqueta-ok' },
  rechazado: { texto: 'Rechazado', clase: 'etiqueta-error' },
  rechazado_companero: { texto: 'Rechazado por el compañero', clase: 'etiqueta-error' },
  cancelado: { texto: 'Cancelado', clase: 'etiqueta-neutra' },
  anulado: { texto: 'Anulado', clase: 'etiqueta-neutra' }
};

export async function render(cont, ctx) {
  const yo = ctx.estado.usuario;
  const admin = ctx.esAdmin();
  const zona = h('div', { class: 'lista-secciones' }, h('p', { class: 'texto-suave', text: 'Cargando…' }));

  cont.append(
    h('div', { class: 'titulo-pagina' },
      h('div', {},
        h('h1', { text: 'Cambios de guardia' }),
        h('p', { class: 'texto-suave', text: 'Propón cesiones o intercambios a compañeros de tu categoría. Deben aceptarlos el compañero y la administración.' })),
      h('button', { class: 'boton', type: 'button', on: { click: () => abrirPropuesta(ctx, null, cargar) } }, icono('mas'), ' Proponer cambio')),
    zona);

  async function cargar() {
    let cambios;
    try {
      cambios = await llamar('cambios.listar');
    } catch (e) {
      zona.replaceChildren(h('p', { class: 'error-formulario', text: e.message }));
      return;
    }
    ctx.actualizarPendientes();
    const paraMi = cambios.filter((c) => c.estado === 'pendiente_companero' && c.destinatario.id === yo.id);
    const paraAprobar = admin ? cambios.filter((c) => c.estado === 'pendiente_admin') : [];
    const mios = cambios.filter((c) => c.solicitante.id === yo.id && (c.estado === 'pendiente_companero' || c.estado === 'pendiente_admin'));
    const usados = new Set([...paraMi, ...paraAprobar, ...mios].map((c) => c.id));
    const historial = cambios.filter((c) => !usados.has(c.id));

    zona.replaceChildren(...[
      seccion('Esperan tu respuesta', paraMi, 'No tienes propuestas pendientes de responder.', (c) => [
        { texto: 'Rechazar', clase: 'boton boton-secundario', fn: () => responder(c, false) },
        { texto: 'Aceptar', clase: 'boton', fn: () => responder(c, true) }]),
      admin ? seccion('Pendientes de aprobación', paraAprobar, 'No hay cambios pendientes de aprobar.', (c) => [
        { texto: 'Rechazar', clase: 'boton boton-secundario', fn: () => resolver(c, false) },
        { texto: 'Aprobar', clase: 'boton', fn: () => resolver(c, true) }]) : null,
      seccion('Mis propuestas en curso', mios, 'No tienes propuestas en curso.', (c) => [
        { texto: 'Cancelar propuesta', clase: 'boton boton-peligro-suave', fn: () => cancelar(c) }]),
      seccion('Historial', historial.slice(0, 50), 'Sin movimientos todavía.', null, true)].filter(Boolean));
  }

  function seccion(titulo, lista, vacio, acciones, plegada) {
    const cuerpo = lista.length
      ? h('div', { class: 'lista-tarjetas' }, lista.map((c) => tarjetaCambio(c, yo, acciones)))
      : h('p', { class: 'texto-suave vacio', text: vacio });
    if (plegada) {
      return h('details', { class: 'seccion' },
        h('summary', {}, h('h2', { text: `${titulo} (${lista.length})` })), cuerpo);
    }
    return h('section', { class: 'seccion' }, h('h2', {}, titulo, lista.length ? h('span', { class: 'contador', text: lista.length }) : null), cuerpo);
  }

  async function responder(c, aceptar) {
    const ok = await confirmar(aceptar ? 'Aceptar cambio' : 'Rechazar cambio',
      aceptar ? 'Si aceptas, el cambio pasará a la administración para su aprobación final.' : '¿Seguro que quieres rechazar esta propuesta?',
      aceptar ? 'Aceptar' : 'Rechazar', !aceptar);
    if (!ok) return;
    try {
      await llamar('cambios.responder', { id: c.id, aceptar });
      aviso(aceptar ? 'Has aceptado el cambio. Queda pendiente de aprobación.' : 'Propuesta rechazada.');
    } catch (e) { aviso(e.message, 'error'); }
    cargar();
  }

  function resolver(c, aprobar) {
    const comentario = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Opcional' });
    const form = h('form', { class: 'formulario', novalidate: true },
      tarjetaCambio(c, yo, null),
      campo('Comentario para las personas implicadas', comentario));
    const m = modal({
      titulo: aprobar ? 'Aprobar cambio' : 'Rechazar cambio', contenido: form,
      acciones: [
        { texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() },
        { texto: aprobar ? 'Aprobar y aplicar' : 'Rechazar', clase: aprobar ? 'boton' : 'boton boton-peligro', onClick: (e) => conCarga(e.currentTarget, async () => {
          try {
            await llamar('cambios.resolver', { id: c.id, aprobar, comentario: comentario.value });
            aviso(aprobar ? 'Cambio aprobado: las guardias se han actualizado.' : 'Cambio rechazado.');
            m.cerrar();
          } catch (err) { mensajeError(form, err.message); }
          cargar();
        }) }]
    });
  }

  async function cancelar(c) {
    if (!await confirmar('Cancelar propuesta', '¿Quieres retirar esta propuesta de cambio?', 'Retirar', true)) return;
    try { await llamar('cambios.cancelar', { id: c.id }); aviso('Propuesta cancelada.'); } catch (e) { aviso(e.message, 'error'); }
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

function tarjetaCambio(c, yo, acciones) {
  const est = ESTADOS[c.estado] || { texto: c.estado, clase: 'etiqueta-neutra' };
  const nombre = (p) => (p.id === yo.id ? 'Tú' : p.nombre);
  const titulo = c.tipo === 'cesion'
    ? `${nombre(c.solicitante)} cede una guardia a ${nombre(c.destinatario) === 'Tú' ? 'ti' : nombre(c.destinatario)}`
    : `Intercambio entre ${nombre(c.solicitante)} y ${nombre(c.destinatario) === 'Tú' ? 'ti' : nombre(c.destinatario)}`;
  return h('article', { class: 'tarjeta tarjeta-cambio' },
    h('header', {},
      h('span', { class: 'etiqueta ' + (c.tipo === 'cesion' ? 'etiqueta-info' : 'etiqueta-primaria'), text: c.tipo === 'cesion' ? 'Cesión' : 'Intercambio' }),
      h('span', { class: 'etiqueta ' + est.clase, text: est.texto })),
    h('h3', { text: titulo }),
    h('div', { class: 'guardias-cambio' },
      tarjetaGuardia(c.guardiaOrigen, c.solicitante.id === yo.id ? 'Tu guardia' : `Guardia de ${c.solicitante.nombre}`),
      c.tipo === 'intercambio' ? [h('span', { class: 'flecha', 'aria-hidden': 'true', text: '⇄' }),
        tarjetaGuardia(c.guardiaDestino, c.destinatario.id === yo.id ? 'Tu guardia' : `Guardia de ${c.destinatario.nombre}`)] : null),
    c.motivo ? h('p', { class: 'motivo' }, h('strong', { text: 'Motivo: ' }), c.motivo) : null,
    c.comentario ? h('p', { class: 'motivo' }, h('strong', { text: 'Comentario: ' }), c.comentario) : null,
    h('p', { class: 'texto-suave pequeno', text: `Propuesto el ${fechaHoraDeIso(c.creado)}${c.resueltoEn ? ` · Resuelto el ${fechaHoraDeIso(c.resueltoEn)}` : ''}${c.resueltoPor ? ` por ${c.resueltoPor}` : ''}` }),
    acciones ? h('footer', { class: 'acciones-tarjeta' }, acciones(c).map((a) =>
      h('button', { type: 'button', class: a.clase, text: a.texto, on: { click: (e) => conCarga(e.currentTarget, a.fn) } }))) : null);
}

/**
 * Asistente para proponer un cambio. guardiaInicial puede ser null.
 */
export async function abrirPropuesta(ctx, guardiaInicial, alTerminar) {
  const yo = ctx.estado.usuario;
  const form = h('form', { class: 'formulario', novalidate: true }, h('p', { class: 'texto-suave', text: 'Cargando tus guardias…' }));
  const m = modal({ titulo: 'Proponer cambio de guardia', contenido: form, ancho: 'ancho' });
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
  mias = mias.filter((g) => g.userId === yo.id && g.inicio > ahora && !g.cambioPendiente);
  companeros = companeros.filter((p) => p.categoria === yo.categoria);

  if (!mias.length) {
    form.replaceChildren(h('p', { text: 'No tienes guardias futuras disponibles para cambiar (o ya tienen un cambio pendiente).' }));
    return;
  }
  if (!companeros.length) {
    form.replaceChildren(h('p', { text: 'No hay compañeros activos de tu categoría a los que proponer un cambio.' }));
    return;
  }

  const selMia = selector(mias.map((g) => ({ valor: g.id, texto: `${fechaLarga(g.inicio)} · ${g.tipo}` })), guardiaInicial ? guardiaInicial.id : mias[0].id);
  const radioTipo = (valor, texto, ayuda) => h('label', { class: 'opcion-radio' },
    h('input', { type: 'radio', name: 'tipo-cambio', value: valor, checked: valor === 'intercambio' }),
    h('span', {}, h('strong', { text: texto }), h('small', { text: ayuda })));
  const tipos = h('fieldset', { class: 'grupo-radio' },
    h('legend', { text: 'Tipo de cambio' }),
    radioTipo('intercambio', 'Intercambio', 'Cambias tu guardia por una de tu compañero.'),
    radioTipo('cesion', 'Cesión', 'Tu compañero hace tu guardia sin darte otra a cambio.'));
  const selComp = selector([{ valor: '', texto: 'Selecciona compañero…' }, ...companeros.map((p) => ({ valor: p.id, texto: p.nombre }))], '');
  const selSuya = h('select', { disabled: true }, h('option', { value: '', text: 'Elige primero un compañero' }));
  const campoSuya = campo('Guardia de tu compañero que harías tú', selSuya);
  const motivo = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Opcional: explica el motivo' });

  const tipoActual = () => form.querySelector('input[name=tipo-cambio]:checked').value;
  const actualizarVisibilidad = () => { campoSuya.hidden = tipoActual() !== 'intercambio'; };
  let peticionGuardias = 0;
  selComp.addEventListener('change', async () => {
    const id = selComp.value;
    const n = ++peticionGuardias;
    selSuya.disabled = true;
    selSuya.replaceChildren(h('option', { value: '', text: id ? 'Cargando…' : 'Elige primero un compañero' }));
    if (!id) return;
    try {
      const suyas = await llamar('companeros.guardias', { userId: id });
      if (n !== peticionGuardias) return;
      selSuya.replaceChildren(...(suyas.length
        ? [h('option', { value: '', text: 'Selecciona guardia…' }), ...suyas.map((g) => h('option', { value: g.id, text: `${fechaLarga(g.inicio)} · ${g.tipo}` }))]
        : [h('option', { value: '', text: 'Tu compañero no tiene guardias disponibles' })]));
      selSuya.disabled = !suyas.length;
    } catch (e) { mensajeError(form, e.message); }
  });
  tipos.addEventListener('change', actualizarVisibilidad);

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
          await llamar('cambios.crear', {
            tipo, guardiaOrigenId: selMia.value, destinatarioId: selComp.value,
            guardiaDestinoId: tipo === 'intercambio' ? selSuya.value : undefined, motivo: motivo.value
          });
          aviso('Propuesta enviada. Tu compañero recibirá un correo.');
          m.cerrar();
          if (alTerminar) alTerminar();
        } catch (err) { mensajeError(form, err.message); }
      });
    } }]);
}
