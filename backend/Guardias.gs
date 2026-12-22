/**
 * Guardias y tipos de guardia.
 */

function tipoParaCliente_(t) {
  return {
    id: t.id, nombre: t.nombre, horaInicio: t.horaInicio, duracionHoras: Number(t.duracionHoras),
    color: t.color, categorias: t.categorias ? t.categorias.split('|') : [], activo: t.activo === '1', dias: diasTipo_(t)
  };
}

function horario_(fecha, tipo) {
  var inicio = fecha + 'T' + tipo.horaInicio;
  return { inicio: inicio, fin: sumarHoras_(inicio, Number(tipo.duracionHoras)) };
}

function indices_() {
  var usuarios = {}, tipos = {};
  tabla_('Usuarios').todas().forEach(function (u) { usuarios[u.id] = u; });
  tabla_('TiposGuardia').todas().forEach(function (t) { tipos[t.id] = t; });
  return { usuarios: usuarios, tipos: tipos };
}

function guardiaParaCliente_(g, idx, pendientes, extra) {
  var u = idx.usuarios[g.userId] || { nombre: '(desconocido)', apellidos: '', categoria: '' };
  var t = idx.tipos[g.tipoId] || { nombre: '(tipo eliminado)', color: '#94a3b8' };
  return {
    id: g.id, userId: g.userId, persona: nombreCompleto_(u), categoria: u.categoria,
    tipoId: g.tipoId, tipo: t.nombre, color: t.color, fecha: g.fecha, inicio: g.inicio, fin: g.fin,
    notas: g.notas, cambioPendiente: !!(pendientes && pendientes[g.id]), excepcion: g.excepcion || '',
    horas: horasGuardia_(g),
    provisional: !!(extra && extra.rc && periodoBorrador_(extra.rc, g.fecha)),
    incidencia: !!(extra && extra.incidencias && extra.incidencias[g.id])
  };
}

function guardiasConCambioPendiente_() {
  var mapa = {};
  tabla_('Cambios').todas().forEach(function (c) {
    if (c.estado === APP.ESTADOS_CAMBIO.PENDIENTE_COMPANERO || c.estado === APP.ESTADOS_CAMBIO.PENDIENTE_ADMIN) {
      mapa[c.guardiaOrigenId] = true;
      if (c.guardiaDestinoId) mapa[c.guardiaDestinoId] = true;
    }
  });
  return mapa;
}

function accionGuardiasListar_(ctx, datos) {
  datos = datos || {};
  var desde = fecha_(datos.desde, 'desde');
  var hasta = fecha_(datos.hasta, 'hasta');
  var dias = diasEntre_(desde, hasta);
  if (dias < 0 || dias > APP.MAX_RANGO_DIAS) throw errorApp_('DATOS', 'Rango de fechas no válido.');
  var iniRango = desde + 'T00:00';
  var finRango = sumarDias_(hasta, 1) + 'T00:00';

  var yo = ctx.usuario;
  var filtroUsuario = null, filtroCategoria = null;
  if (!esAdmin_(yo)) {
    filtroUsuario = yo.id;
  } else {
    if (datos.userId) filtroUsuario = id_(datos.userId, 'persona');
    if (datos.categoria) filtroCategoria = texto_(datos.categoria, 'categoría', 40, false);
  }

  var idx = indices_();
  var pendientes = guardiasConCambioPendiente_();
  var extra = { rc: { periodos: tabla_('Periodos').todas() }, incidencias: incidenciasAbiertas_() };
  return tabla_('Guardias').filtrar(function (g) {
    if (!(g.inicio < finRango && g.fin > iniRango)) return false;
    if (filtroUsuario && g.userId !== filtroUsuario) return false;
    if (filtroCategoria && (!idx.usuarios[g.userId] || idx.usuarios[g.userId].categoria !== filtroCategoria)) return false;
    return true;
  }).map(function (g) { return guardiaParaCliente_(g, idx, pendientes, extra); })
    .sort(function (a, b) { return a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0; });
}

function validarGuardia_(datos) {
  var userId = id_(datos.userId, 'persona');
  var fecha = fecha_(datos.fecha);
  var tipoId = id_(datos.tipoId, 'tipo de guardia');
  var notas = texto_(datos.notas, 'notas', APP.MAX_NOTAS, false);
  var u = tabla_('Usuarios').buscar('id', userId);
  if (!u || u.activo !== '1') throw errorApp_('DATOS', 'La persona no existe o está desactivada.');
  var tipo = tabla_('TiposGuardia').buscar('id', tipoId);
  if (!tipo || tipo.activo !== '1') throw errorApp_('DATOS', 'Tipo de guardia no válido.');
  var h = horario_(fecha, tipo);
  return { userId: userId, fecha: fecha, tipoId: tipoId, notas: notas, inicio: h.inicio, fin: h.fin };
}

function accionGuardiasCrear_(ctx, datos) {
  var v = validarGuardia_(datos || {});
  var excepcion = exigirReglas_(evaluarAsignacion_(contextoReglas_(), v.userId, v), datos, true);
  var ahora = new Date().toISOString();
  var g = {
    id: Utilities.getUuid(), userId: v.userId, fecha: v.fecha, tipoId: v.tipoId, inicio: v.inicio, fin: v.fin,
    notas: v.notas, creadoPor: ctx.usuario.id, creado: ahora, actualizado: ahora, excepcion: excepcion
  };
  tabla_('Guardias').insertar(g);
  auditar_(ctx.usuario.id, 'guardia_creada', { id: g.id, userId: g.userId, fecha: g.fecha, tipoId: g.tipoId, excepcion: excepcion });
  return guardiaParaCliente_(g, indices_(), {});
}

function accionGuardiasActualizar_(ctx, datos) {
  datos = datos || {};
  var t = tabla_('Guardias');
  var g = t.buscar('id', id_(datos.id));
  if (!g) throw errorApp_('NO_ENCONTRADO', 'Guardia no encontrada.');
  var v = validarGuardia_(datos);
  var antes = { userId: g.userId, fecha: g.fecha, tipoId: g.tipoId };
  var cambiaAsignacion = v.userId !== g.userId || v.fecha !== g.fecha || v.tipoId !== g.tipoId;
  if (cambiaAsignacion) {
    var excepcion = exigirReglas_(evaluarAsignacion_(contextoReglas_(), v.userId, v, { ignorar: [g.id] }), datos, true);
    g.excepcion = excepcion;
  }
  g.userId = v.userId; g.fecha = v.fecha; g.tipoId = v.tipoId; g.inicio = v.inicio; g.fin = v.fin;
  g.notas = v.notas; g.actualizado = new Date().toISOString();
  t.actualizar(g);
  if (cambiaAsignacion) anularCambiosDeGuardia_(g.id, ctx.usuario.id);
  if (antes.userId !== g.userId) {
    var reasignada = {};
    reasignada[g.id] = true;
    cerrarIncidencias_(reasignada, ctx.usuario.id, 'cubierta', '', g.userId);
  }
  auditar_(ctx.usuario.id, 'guardia_actualizada', { id: g.id, antes: antes, despues: { userId: g.userId, fecha: g.fecha, tipoId: g.tipoId } });
  return guardiaParaCliente_(g, indices_(), guardiasConCambioPendiente_());
}

function accionGuardiasEliminar_(ctx, datos) {
  var t = tabla_('Guardias');
  var g = t.buscar('id', id_(datos && datos.id));
  if (!g) throw errorApp_('NO_ENCONTRADO', 'Guardia no encontrada.');
  anularCambiosDeGuardia_(g.id, ctx.usuario.id);
  var eliminada = {};
  eliminada[g.id] = true;
  cerrarIncidencias_(eliminada, ctx.usuario.id, 'anulada', 'La guardia se eliminó.');
  t.eliminar(tabla_('Guardias').buscar('id', g.id));
  auditar_(ctx.usuario.id, 'guardia_eliminada', { id: g.id, userId: g.userId, fecha: g.fecha, tipoId: g.tipoId });
  return { ok: true };
}

// ---------- tipos de guardia ----------

function accionTiposListar_() {
  return tabla_('TiposGuardia').todas().map(tipoParaCliente_);
}

function accionTiposGuardar_(ctx, datos) {
  datos = datos || {};
  var t = tabla_('TiposGuardia');
  var nombre = texto_(datos.nombre, 'nombre', 40, true);
  var horaInicio = hora_(datos.horaInicio);
  var duracion = Number(datos.duracionHoras);
  if (!(duracion >= 1 && duracion <= 48) || Math.round(duracion * 2) !== duracion * 2) {
    throw errorApp_('DATOS', 'La duración debe estar entre 1 y 48 horas (múltiplos de media hora).');
  }
  var color = texto_(datos.color || '#0f766e', 'color', 7, true);
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw errorApp_('DATOS', 'Color no válido.');
  var cats = Array.isArray(datos.categorias) ? datos.categorias : [];
  var validas = categorias_();
  cats.forEach(function (c) { if (validas.indexOf(c) < 0) throw errorApp_('DATOS', 'Categoría no válida.'); });
  var activo = datos.activo === undefined ? true : booleano_(datos.activo);

  var tipo;
  if (datos.id) {
    tipo = t.buscar('id', id_(datos.id));
    if (!tipo) throw errorApp_('NO_ENCONTRADO', 'Tipo no encontrado.');
    var cambiaHorario = tipo.horaInicio !== horaInicio || Number(tipo.duracionHoras) !== duracion;
    if (cambiaHorario && tabla_('Guardias').buscar('tipoId', tipo.id)) {
      throw errorApp_('EN_USO', 'No se puede cambiar el horario de un tipo con guardias asignadas. Crea un tipo nuevo.');
    }
  } else {
    tipo = { id: Utilities.getUuid() };
  }
  tipo.nombre = nombre; tipo.horaInicio = horaInicio; tipo.duracionHoras = String(duracion);
  tipo.color = color.toLowerCase(); tipo.categorias = cats.join('|'); tipo.activo = activo ? '1' : '0';
  // Si no se indica, se conserva: perderlo dejaría de aplicar el horario del Cap. II
  if (datos.dias !== undefined || !tipo.dias) tipo.dias = datos.dias;
  tipo.dias = diasTipo_(tipo);
  if (tipo._fila) t.actualizar(tipo); else t.insertar(tipo);
  auditar_(ctx.usuario.id, datos.id ? 'tipo_actualizado' : 'tipo_creado', { id: tipo.id, nombre: tipo.nombre });
  return tipoParaCliente_(tipo);
}

function accionTiposEliminar_(ctx, datos) {
  var t = tabla_('TiposGuardia');
  var tipo = t.buscar('id', id_(datos && datos.id));
  if (!tipo) throw errorApp_('NO_ENCONTRADO', 'Tipo no encontrado.');
  if (tabla_('Guardias').buscar('tipoId', tipo.id)) {
    throw errorApp_('EN_USO', 'Hay guardias con este tipo. Desactívalo en lugar de eliminarlo.');
  }
  t.eliminar(tipo);
  auditar_(ctx.usuario.id, 'tipo_eliminado', { id: tipo.id, nombre: tipo.nombre });
  return { ok: true };
}

function incidenciasAbiertas_() {
  var m = {};
  tabla_('Incidencias').todas().forEach(function (i) { if (i.estado === 'abierta') m[i.guardiaId] = true; });
  return m;
}
