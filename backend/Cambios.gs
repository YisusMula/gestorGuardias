/**
 * Propuestas de cambio de guardia: cesión e intercambio.
 *
 * pendiente_companero --(compañero acepta)--> pendiente_admin --(admin)--> aprobado | rechazado
 *                     --(compañero rechaza)--> rechazado_companero
 * Cualquier estado pendiente --(solicitante cancela)--> cancelado
 * Cualquier estado pendiente --(la guardia cambia o se borra)--> anulado
 */


function esPendiente_(c) {
  return c.estado === APP.ESTADOS_CAMBIO.PENDIENTE_COMPANERO || c.estado === APP.ESTADOS_CAMBIO.PENDIENTE_ADMIN;
}

function cambioParaCliente_(c, idx, guardias) {
  function g(id) {
    var x = id ? guardias[id] : null;
    if (!x) return null;
    var t = idx.tipos[x.tipoId] || { nombre: '(tipo eliminado)', color: '#94a3b8' };
    return { id: x.id, fecha: x.fecha, inicio: x.inicio, fin: x.fin, tipo: t.nombre, color: t.color };
  }
  function p(id) {
    var u = idx.usuarios[id];
    return u ? { id: u.id, nombre: nombreCompleto_(u), categoria: u.categoria } : { id: id, nombre: '(desconocido)', categoria: '' };
  }
  var resolutor = c.resueltoPor ? p(c.resueltoPor) : null;
  return {
    id: c.id, tipo: c.tipo, estado: c.estado, motivo: c.motivo, comentario: c.comentario,
    solicitante: p(c.solicitanteId), destinatario: p(c.destinatarioId),
    guardiaOrigen: g(c.guardiaOrigenId), guardiaDestino: g(c.guardiaDestinoId),
    creado: c.creado, respondidoEn: c.respondidoEn, resueltoEn: c.resueltoEn,
    resueltoPor: resolutor ? resolutor.nombre : ''
  };
}

function mapaGuardias_() {
  var m = {};
  tabla_('Guardias').todas().forEach(function (g) { m[g.id] = g; });
  return m;
}

function accionCambiosListar_(ctx, datos) {
  var yo = ctx.usuario;
  var idx = indices_();
  var guardias = mapaGuardias_();
  return tabla_('Cambios').filtrar(function (c) {
    return esAdmin_(yo) || c.solicitanteId === yo.id || c.destinatarioId === yo.id;
  }).sort(function (a, b) { return a.creado < b.creado ? 1 : -1; })
    .slice(0, 300)
    .map(function (c) { return cambioParaCliente_(c, idx, guardias); });
}

/** Guardias futuras de un compañero de la misma categoría, para elegir el intercambio. */
function accionCompanerosGuardias_(ctx, datos) {
  var yo = ctx.usuario;
  var otro = tabla_('Usuarios').buscar('id', id_(datos && datos.userId, 'compañero'));
  if (!otro || otro.activo !== '1' || otro.id === yo.id || (!esAdmin_(yo) && otro.categoria !== yo.categoria)) {
    throw errorApp_('PERMISO', 'Solo puedes consultar compañeros de tu categoría.');
  }
  var ahora = ahoraLocal_();
  var limite = sumarDias_(ahora.substring(0, 10), 365) + 'T00:00';
  var idx = indices_();
  var pendientes = guardiasConCambioPendiente_();
  var incidencias = incidenciasAbiertas_();
  var rc = { periodos: tabla_('Periodos').todas() };
  return tabla_('Guardias').filtrar(function (g) {
    return g.userId === otro.id && g.inicio > ahora && g.inicio < limite && !pendientes[g.id] &&
      !incidencias[g.id] && !periodoBorrador_(rc, g.fecha);
  }).sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; })
    .map(function (g) {
      var t = idx.tipos[g.tipoId] || { nombre: '', color: '#94a3b8' };
      return { id: g.id, fecha: g.fecha, inicio: g.inicio, fin: g.fin, tipo: t.nombre, color: t.color };
    });
}

function accionCambiosCrear_(ctx, datos) {
  datos = datos || {};
  var yo = ctx.usuario;
  var tipo = datos.tipo === 'intercambio' ? 'intercambio' : datos.tipo === 'cesion' ? 'cesion' : null;
  if (!tipo) throw errorApp_('DATOS', 'Tipo de cambio no válido.');
  var guardias = tabla_('Guardias');
  var origen = guardias.buscar('id', id_(datos.guardiaOrigenId, 'guardia'));
  if (!origen || origen.userId !== yo.id) throw errorApp_('PERMISO', 'Solo puedes proponer cambios de tus propias guardias.');
  var ahora = ahoraLocal_();
  if (origen.inicio <= ahora) throw errorApp_('DATOS', 'No se pueden cambiar guardias ya comenzadas o pasadas.');

  var dest = tabla_('Usuarios').buscar('id', id_(datos.destinatarioId, 'compañero'));
  if (!dest || dest.activo !== '1' || dest.id === yo.id) throw errorApp_('DATOS', 'Compañero no válido.');
  if (dest.categoria !== yo.categoria) throw errorApp_('PERMISO', 'Solo puedes proponer cambios a compañeros de tu misma categoría.');

  var destino = null;
  if (tipo === 'intercambio') {
    destino = guardias.buscar('id', id_(datos.guardiaDestinoId, 'guardia del compañero'));
    if (!destino || destino.userId !== dest.id) throw errorApp_('DATOS', 'La guardia elegida no pertenece a ese compañero.');
    if (destino.inicio <= ahora) throw errorApp_('DATOS', 'La guardia del compañero ya ha comenzado o es pasada.');
  }
  var motivo = texto_(datos.motivo, 'motivo', 300, false);

  var pendientes = guardiasConCambioPendiente_();
  if (pendientes[origen.id] || (destino && pendientes[destino.id])) {
    throw errorApp_('DUPLICADO', 'Ya hay una propuesta pendiente para alguna de estas guardias.');
  }
  var ev = evaluarCambio_(tipo, origen, destino, dest.id);
  if (ev.errores.length) throw errorApp_('REGLAS', ev.errores.join(' '));

  var c = {
    id: Utilities.getUuid(), tipo: tipo, solicitanteId: yo.id, guardiaOrigenId: origen.id,
    destinatarioId: dest.id, guardiaDestinoId: destino ? destino.id : '', motivo: motivo,
    estado: APP.ESTADOS_CAMBIO.PENDIENTE_COMPANERO, creado: new Date().toISOString(),
    respondidoEn: '', resueltoPor: '', resueltoEn: '', comentario: ''
  };
  tabla_('Cambios').insertar(c);
  auditar_(yo.id, 'cambio_propuesto', { id: c.id, tipo: tipo, destinatarioId: dest.id });

  enviarCorreo_(dest.email, 'Te han propuesto un cambio de guardia',
    '<p>Hola ' + escHtml_(dest.nombre) + ',</p><p><b>' + escHtml_(nombreCompleto_(yo)) + '</b> te propone ' +
    (tipo === 'cesion' ? 'cederte su guardia del <b>' + escHtml_(formatoLegible_(origen.inicio)) + '</b>.'
      : 'intercambiar su guardia del <b>' + escHtml_(formatoLegible_(origen.inicio)) + '</b> por tu guardia del <b>' +
      escHtml_(formatoLegible_(destino.inicio)) + '</b>.') +
    '</p><p>Entra en la aplicación (apartado <i>Cambios</i>) para aceptarlo o rechazarlo.</p>' +
    botonCorreo_(urlWeb_('#/cambios'), 'Ver propuesta'));

  var resultado = cambioParaCliente_(c, indices_(), mapaGuardias_());
  resultado.avisos = ev.avisos;
  return resultado;
}

/**
 * Reglas de una permuta (Cap. VI) y del resultado para ambas personas (límites, descansos, coincidencias...).
 * Devuelve { errores, avisos }.
 */
function evaluarCambio_(tipo, origen, destino, destinatarioId) {
  var rc = contextoReglas_();
  var R = rc.reglas;
  var res = { errores: [], avisos: [] };
  var sol = rc.usuarios[origen.userId], dest = rc.usuarios[destinatarioId];
  if (tipo === 'cesion' && !R.permitirCesiones) {
    res.errores.push('Según la Instrucción de Atención Continuada, los cambios solo pueden hacerse mediante permuta (intercambio) entre profesionales.');
  }
  if (periodoBorrador_(rc, origen.fecha) || (destino && periodoBorrador_(rc, destino.fecha))) {
    res.errores.push('Las guardias de un cuadrante provisional no se pueden permutar: espera a que se publique el cuadrante definitivo.');
  }
  var incidencias = incidenciasAbiertas_();
  if (incidencias[origen.id] || (destino && incidencias[destino.id])) {
    res.errores.push('Una de las guardias no está disponible para permutar.'); // sin revelar que hay una incidencia
  }
  if (sol && dest && (tipoPersonal_(sol) === 'residente') !== (tipoPersonal_(dest) === 'residente')) {
    res.errores.push('Un residente (MIR/EIR) solo puede permutar con otro residente.');
  }
  if (destino && R.permutaMismaDuracion && horasGuardia_(origen) !== horasGuardia_(destino)) {
    res.errores.push('La permuta no puede alterar el cómputo horario: las dos guardias deben durar lo mismo (' +
      horasGuardia_(origen) + ' h y ' + horasGuardia_(destino) + ' h).');
  }
  var ignorar = [origen.id].concat(destino ? [destino.id] : []);
  var extrasD = {}, extrasS = {};
  if (destino) { extrasD[origen.userId] = [destino]; extrasS[destinatarioId] = [origen]; }
  var evs = [evaluarAsignacion_(rc, destinatarioId, origen, { ignorar: ignorar, extrasDe: extrasD })];
  if (destino) evs.push(evaluarAsignacion_(rc, origen.userId, destino, { ignorar: ignorar, extrasDe: extrasS }));
  evs.forEach(function (ev) {
    ev.errores.forEach(function (e) { if (res.errores.indexOf(e) < 0) res.errores.push(e); });
    ev.avisos.forEach(function (a) { if (res.avisos.indexOf(a) < 0) res.avisos.push(a); });
  });
  return res;
}

function cargarCambio_(datos) {
  var c = tabla_('Cambios').buscar('id', id_(datos && datos.id));
  if (!c) throw errorApp_('NO_ENCONTRADO', 'Propuesta no encontrada.');
  return c;
}

function accionCambiosResponder_(ctx, datos) {
  var yo = ctx.usuario;
  var c = cargarCambio_(datos);
  if (c.destinatarioId !== yo.id) throw errorApp_('PERMISO', 'Esta propuesta no va dirigida a ti.');
  if (c.estado !== APP.ESTADOS_CAMBIO.PENDIENTE_COMPANERO) throw errorApp_('ESTADO', 'Esta propuesta ya no está pendiente de tu respuesta.');
  var acepta = booleano_(datos.aceptar);
  if (acepta) {
    var gv = comprobarVigencia_(c);
    var evr = evaluarCambio_(c.tipo, gv.origen, gv.destino, c.destinatarioId);
    if (evr.errores.length) throw errorApp_('REGLAS', evr.errores.join(' '));
  }
  c.estado = acepta ? APP.ESTADOS_CAMBIO.PENDIENTE_ADMIN : APP.ESTADOS_CAMBIO.RECHAZADO_COMPANERO;
  c.respondidoEn = new Date().toISOString();
  tabla_('Cambios').actualizar(c);
  auditar_(yo.id, acepta ? 'cambio_aceptado_companero' : 'cambio_rechazado_companero', { id: c.id });

  var idx = indices_();
  var sol = idx.usuarios[c.solicitanteId];
  if (acepta) {
    tabla_('Usuarios').filtrar(function (u) { return u.activo === '1' && esAdmin_(u); }).forEach(function (a) {
      enviarCorreo_(a.email, 'Cambio de guardia pendiente de aprobación',
        '<p>Hay un cambio de guardia entre <b>' + escHtml_(nombreCompleto_(sol)) + '</b> y <b>' +
        escHtml_(nombreCompleto_(yo)) + '</b> pendiente de tu aprobación.</p>' + botonCorreo_(urlWeb_('#/cambios'), 'Revisar'));
    });
  } else if (sol) {
    enviarCorreo_(sol.email, 'Propuesta de cambio rechazada',
      '<p>' + escHtml_(nombreCompleto_(yo)) + ' ha rechazado tu propuesta de cambio de guardia.</p>');
  }
  return cambioParaCliente_(c, idx, mapaGuardias_());
}

/** Comprueba que las guardias siguen como estaban al proponer el cambio. Si no, anula la propuesta. */
function comprobarVigencia_(c) {
  var g = mapaGuardias_();
  var origen = g[c.guardiaOrigenId];
  var destino = c.guardiaDestinoId ? g[c.guardiaDestinoId] : null;
  var ahora = ahoraLocal_();
  var motivo = null;
  if (!origen || origen.userId !== c.solicitanteId) motivo = 'La guardia original ha cambiado.';
  else if (c.tipo === 'intercambio' && (!destino || destino.userId !== c.destinatarioId)) motivo = 'La guardia del compañero ha cambiado.';
  else if (origen.inicio <= ahora || (destino && destino.inicio <= ahora)) motivo = 'La guardia ya ha comenzado.';
  if (!motivo) {
    var u = indices_().usuarios;
    var s = u[c.solicitanteId], d = u[c.destinatarioId];
    if (!s || !d || s.activo !== '1' || d.activo !== '1' || s.categoria !== d.categoria) motivo = 'Las personas implicadas han cambiado.';
  }
  if (motivo) {
    c.estado = APP.ESTADOS_CAMBIO.ANULADO;
    c.comentario = motivo;
    c.resueltoEn = new Date().toISOString();
    tabla_('Cambios').actualizar(c);
    // Se confirma la anulación aunque se lance el error (la petición no se revierte).
    throw errorApp_('ANULADO', motivo + ' La propuesta se ha anulado.');
  }
  return { origen: origen, destino: destino };
}

function accionCambiosResolver_(ctx, datos) {
  var yo = ctx.usuario;
  var c = cargarCambio_(datos);
  if (c.estado !== APP.ESTADOS_CAMBIO.PENDIENTE_ADMIN) throw errorApp_('ESTADO', 'Esta propuesta no está pendiente de aprobación.');
  if (c.solicitanteId === yo.id || c.destinatarioId === yo.id) {
    throw errorApp_('PERMISO', 'No puedes resolver un cambio en el que participas. Debe hacerlo otra persona de administración.');
  }
  var aprueba = booleano_(datos.aprobar);
  var comentario = texto_(datos.comentario, 'comentario', 300, false);

  if (aprueba) {
    var gs = comprobarVigencia_(c);
    var excepcion = exigirReglas_(evaluarCambio_(c.tipo, gs.origen, gs.destino, c.destinatarioId), datos, true);
    var tg = tabla_('Guardias');
    var ahoraIso = new Date().toISOString();
    var origen = tg.buscar('id', gs.origen.id);
    origen.userId = c.destinatarioId; origen.actualizado = ahoraIso;
    if (excepcion) origen.excepcion = excepcion;
    tg.actualizar(origen);
    if (c.tipo === 'intercambio') {
      var destino = tabla_('Guardias').buscar('id', gs.destino.id);
      destino.userId = c.solicitanteId; destino.actualizado = ahoraIso;
      if (excepcion) destino.excepcion = excepcion;
      tabla_('Guardias').actualizar(destino);
    }
    if (excepcion) auditar_(yo.id, 'excepcion_autorizada', { cambioId: c.id, motivo: excepcion });
  }
  c = tabla_('Cambios').buscar('id', c.id);
  c.estado = aprueba ? APP.ESTADOS_CAMBIO.APROBADO : APP.ESTADOS_CAMBIO.RECHAZADO;
  c.resueltoPor = yo.id;
  c.resueltoEn = new Date().toISOString();
  c.comentario = comentario;
  tabla_('Cambios').actualizar(c);
  auditar_(yo.id, aprueba ? 'cambio_aprobado' : 'cambio_rechazado', { id: c.id });

  var idx = indices_();
  [c.solicitanteId, c.destinatarioId].forEach(function (id) {
    var u = idx.usuarios[id];
    if (!u) return;
    enviarCorreo_(u.email, aprueba ? 'Cambio de guardia aprobado' : 'Cambio de guardia rechazado',
      '<p>El cambio de guardia entre <b>' + escHtml_(nombreCompleto_(idx.usuarios[c.solicitanteId])) + '</b> y <b>' +
      escHtml_(nombreCompleto_(idx.usuarios[c.destinatarioId])) + '</b> ha sido <b>' + (aprueba ? 'aprobado' : 'rechazado') + '</b>.</p>' +
      (comentario ? '<p>Comentario: ' + escHtml_(comentario) + '</p>' : '') +
      botonCorreo_(urlWeb_('#/calendario'), 'Ver mis guardias'));
  });
  return cambioParaCliente_(c, idx, mapaGuardias_());
}

function accionCambiosCancelar_(ctx, datos) {
  var c = cargarCambio_(datos);
  if (c.solicitanteId !== ctx.usuario.id) throw errorApp_('PERMISO', 'Solo quien propone el cambio puede cancelarlo.');
  if (!esPendiente_(c)) throw errorApp_('ESTADO', 'La propuesta ya no está pendiente.');
  c.estado = APP.ESTADOS_CAMBIO.CANCELADO;
  c.resueltoEn = new Date().toISOString();
  tabla_('Cambios').actualizar(c);
  auditar_(ctx.usuario.id, 'cambio_cancelado', { id: c.id });
  return cambioParaCliente_(c, indices_(), mapaGuardias_());
}

function anularCambios_(filtro, actorId, motivo) {
  var t = tabla_('Cambios');
  t.filtrar(function (c) { return esPendiente_(c) && filtro(c); }).forEach(function (c) {
    var fila = t.buscar('id', c.id);
    fila.estado = APP.ESTADOS_CAMBIO.ANULADO;
    fila.comentario = motivo;
    fila.resueltoPor = actorId || '';
    fila.resueltoEn = new Date().toISOString();
    t.actualizar(fila);
    auditar_(actorId, 'cambio_anulado', { id: c.id, motivo: motivo });
  });
}

function anularCambiosDeGuardia_(guardiaId, actorId) {
  anularCambios_(function (c) { return c.guardiaOrigenId === guardiaId || c.guardiaDestinoId === guardiaId; },
    actorId, 'La guardia fue modificada o eliminada por administración.');
}

function anularCambiosDeUsuario_(userId, actorId) {
  anularCambios_(function (c) { return c.solicitanteId === userId || c.destinatarioId === userId; },
    actorId, 'Cambió la situación de una de las personas implicadas.');
}

function urlWeb_(ruta) {
  var base = config_('URL_WEB', '');
  if (base && base.charAt(base.length - 1) !== '/') base += '/';
  return base + (ruta || '');
}
