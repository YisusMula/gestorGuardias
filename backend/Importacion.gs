/**
 * Importación masiva de guardias (cuadrante leído de un PDF en el navegador, o JSON de un chat de IA).
 *
 * El navegador identifica a cada persona y envía filas { userId, fecha, tipoId?, notas? }.
 * Aquí se valida TODO de nuevo con el reglamento (no se confía en el cliente):
 *   - modo 'simular': devuelve qué pasaría con cada fila, sin escribir nada.
 *   - modo 'aplicar': escribe las filas válidas (y elimina las sustituidas) en una sola operación.
 * Opcionalmente sustituye las guardias existentes de un rango de fechas y categorías.
 */

function accionGuardiasImportar_(ctx, datos) {
  if (datos.modo !== 'simular' && datos.modo !== 'aplicar') throw errorApp_('DATOS', 'Modo de importación no válido.');
  var aplicar = datos.modo === 'aplicar';
  if (!Array.isArray(datos.filas)) throw errorApp_('DATOS', 'No hay guardias que importar.');
  if (!datos.filas.length) throw errorApp_('DATOS', 'El archivo no contiene guardias.');
  if (datos.filas.length > APP.MAX_FILAS_IMPORTACION) {
    throw errorApp_('DATOS', 'Demasiadas guardias en una sola importación (máximo ' + APP.MAX_FILAS_IMPORTACION + '). Divide el archivo por meses.');
  }
  var origen = texto_(datos.origen, 'origen', 120, false);
  var autorizar = datos.autorizarExcepcion === true;
  var motivo = autorizar && aplicar ? texto_(datos.motivoExcepcion, 'motivo de la autorización', 200, true) : '';
  var notificar = datos.notificar === true;
  var rc = contextoReglas_();

  // 1. Validar el formato de cada fila
  var filas = datos.filas.map(function (f, i) {
    var fila = { indice: i, errores: [], avisos: [], estado: '' };
    try {
      if (!f || typeof f !== 'object' || Array.isArray(f)) throw errorApp_('DATOS', 'Fila no válida.');
      fila.userId = id_(f.userId, 'persona');
      fila.fecha = fecha_(f.fecha);
      fila.tipoId = f.tipoId ? id_(f.tipoId, 'tipo de guardia') : '';
      fila.notas = texto_(f.notas, 'notas', APP.MAX_NOTAS, false);
    } catch (e) {
      if (!e.esApp) throw e;
      fila.errores.push(e.message);
    }
    return fila;
  });

  // 2. Persona, tipo de guardia (según el día, Cap. II) y horario
  var vistas = {};
  filas.forEach(function (f) {
    if (f.errores.length) return;
    var u = rc.usuarios[f.userId];
    if (!u || u.activo !== '1') { f.errores.push('La persona no existe o está desactivada.'); return; }
    f.usuario = u;
    var tipo = f.tipoId ? rc.tipos[f.tipoId] : tipoParaFecha_(rc, f.fecha, u.categoria);
    if (!tipo || tipo.activo !== '1') {
      f.errores.push(f.tipoId ? 'Tipo de guardia no válido.' : 'No hay ningún tipo de guardia activo para ese día y categoría.');
      return;
    }
    f.tipo = tipo;
    f.tipoId = tipo.id;
    var h = horario_(f.fecha, tipo);
    f.inicio = h.inicio;
    f.fin = h.fin;
    var clave = f.userId + '|' + f.fecha;
    if (vistas[clave]) { f.errores.push('Guardia repetida en el archivo (misma persona y día).'); return; }
    vistas[clave] = true;
  });

  // 3. Guardias que ya existen tal cual (se conservan) y, si se pide, las que se sustituyen
  var existentes = {};
  Object.keys(rc.porUsuario).forEach(function (uid) {
    rc.porUsuario[uid].forEach(function (g) { existentes[g.userId + '|' + g.fecha + '|' + g.tipoId] = g; });
  });
  var conservar = {};
  filas.forEach(function (f) {
    if (f.errores.length) return;
    var g = existentes[f.userId + '|' + f.fecha + '|' + f.tipoId];
    if (g) { f.estado = 'existe'; conservar[g.id] = true; }
  });

  var sustituir = validarSustitucion_(datos.sustituir);
  var aEliminar = [];
  if (sustituir) {
    Object.keys(rc.porUsuario).forEach(function (uid) {
      var u = rc.usuarios[uid];
      if (!u || sustituir.categorias.indexOf(u.categoria) < 0) return;
      rc.porUsuario[uid] = rc.porUsuario[uid].filter(function (g) {
        var sale = g.fecha >= sustituir.desde && g.fecha <= sustituir.hasta && !conservar[g.id];
        if (sale) aEliminar.push(g);
        return !sale;
      });
    });
  }

  // 4. Reglamento, por orden de fecha (y el personal de plantilla antes que los residentes,
  //    para que un residente pueda estar supervisado por una guardia del mismo archivo)
  var orden = filas.filter(function (f) { return !f.errores.length && f.estado !== 'existe'; }).sort(function (a, b) {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    return (tipoPersonal_(a.usuario) === 'residente' ? 1 : 0) - (tipoPersonal_(b.usuario) === 'residente' ? 1 : 0);
  });
  var nuevas = [];
  orden.forEach(function (f) {
    var g = { id: 'importacion-' + f.indice, userId: f.userId, fecha: f.fecha, tipoId: f.tipoId, inicio: f.inicio, fin: f.fin };
    var ev = evaluarAsignacion_(rc, f.userId, g, {});
    if (ev.errores.length) { f.errores = ev.errores; return; }
    f.avisos = ev.avisos;
    if (ev.avisos.length && !autorizar) { f.estado = 'aviso'; return; }
    f.estado = ev.avisos.length ? 'autorizada' : 'nueva';
    (rc.porUsuario[f.userId] = rc.porUsuario[f.userId] || []).push(g);
    nuevas.push(f);
  });
  filas.forEach(function (f) { if (f.errores.length) f.estado = 'error'; });

  var pendientes = guardiasConCambioPendiente_();
  var incidencias = incidenciasAbiertas_();
  var resultado = {
    resumen: {
      total: filas.length,
      nuevas: filas.filter(function (f) { return f.estado === 'nueva'; }).length,
      autorizadas: filas.filter(function (f) { return f.estado === 'autorizada'; }).length,
      existentes: filas.filter(function (f) { return f.estado === 'existe'; }).length,
      avisos: filas.filter(function (f) { return f.estado === 'aviso'; }).length,
      errores: filas.filter(function (f) { return f.estado === 'error'; }).length,
      eliminar: aEliminar.length,
      aplicado: false
    },
    filas: filas.map(function (f) {
      return { indice: f.indice, estado: f.estado, errores: f.errores, avisos: f.avisos,
        tipo: f.tipo ? f.tipo.nombre : '', color: f.tipo ? f.tipo.color : '', inicio: f.inicio || '', fin: f.fin || '' };
    }),
    eliminar: aEliminar.map(function (g) {
      var u = rc.usuarios[g.userId], t = rc.tipos[g.tipoId];
      return { id: g.id, persona: u ? nombreCompleto_(u) : '(desconocido)', categoria: u ? u.categoria : '', fecha: g.fecha,
        inicio: g.inicio, tipo: t ? t.nombre : '', cambioPendiente: !!pendientes[g.id], incidencia: !!incidencias[g.id] };
    }).sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; })
  };
  if (!aplicar) return resultado;

  // 5. Aplicar: primero eliminar las sustituidas (anulando permutas e incidencias), luego insertar
  var tg = tabla_('Guardias');
  var actor = ctx.usuario.id;
  if (aEliminar.length) {
    var ids = {};
    aEliminar.forEach(function (g) { ids[g.id] = true; anularCambiosDeGuardia_(g.id, actor); });
    anularIncidenciasDeGuardias_(ids, actor, 'La guardia se sustituyó al importar el cuadrante.');
    tg.eliminarVarios(tg.filtrar(function (g) { return ids[g.id]; }));
  }
  var ahora = new Date().toISOString();
  tg.insertarVarios(nuevas.map(function (f) {
    return {
      id: Utilities.getUuid(), userId: f.userId, fecha: f.fecha, tipoId: f.tipoId, inicio: f.inicio, fin: f.fin,
      notas: f.notas, creadoPor: actor, creado: ahora, actualizado: ahora, excepcion: f.estado === 'autorizada' ? motivo : ''
    };
  }));
  auditar_(actor, 'guardias_importadas', {
    origen: origen, creadas: nuevas.length, eliminadas: aEliminar.length, existentes: resultado.resumen.existentes,
    omitidas: resultado.resumen.errores + resultado.resumen.avisos, autorizadas: resultado.resumen.autorizadas,
    motivo: motivo, sustituir: sustituir
  });
  resultado.resumen.aplicado = true;

  if (notificar && (nuevas.length || aEliminar.length)) {
    var afectados = {};
    nuevas.forEach(function (f) { afectados[f.userId] = true; });
    aEliminar.forEach(function (g) { afectados[g.userId] = true; });
    var correos = Object.keys(afectados).map(function (id) { return rc.usuarios[id]; })
      .filter(function (u) { return u && u.activo === '1' && u.passHash; }).map(function (u) { return u.email; });
    var fechas = nuevas.map(function (f) { return f.fecha; }).concat(aEliminar.map(function (g) { return g.fecha; })).sort();
    if (correos.length) {
      enviarCorreo_(ctx.usuario.email, 'Tus guardias se han actualizado',
        '<p>Se ha actualizado el cuadrante de guardias entre el <b>' + escHtml_(formatoLegible_(fechas[0] + 'T00:00').substring(0, 10)) +
        '</b> y el <b>' + escHtml_(formatoLegible_(fechas[fechas.length - 1] + 'T00:00').substring(0, 10)) + '</b>, y tus guardias han cambiado.</p>' +
        botonCorreo_(urlWeb_('#/calendario'), 'Ver mis guardias'), correos);
    }
  }
  return resultado;
}

/** { desde, hasta, categorias } o null. */
function validarSustitucion_(s) {
  if (s === undefined || s === null || s === false) return null;
  if (typeof s !== 'object' || Array.isArray(s)) throw errorApp_('DATOS', 'Opciones de sustitución no válidas.');
  var desde = fecha_(s.desde, 'desde'), hasta = fecha_(s.hasta, 'hasta');
  if (hasta < desde || diasEntre_(desde, hasta) > APP.MAX_RANGO_DIAS) throw errorApp_('DATOS', 'Rango de sustitución no válido.');
  if (!Array.isArray(s.categorias) || !s.categorias.length) throw errorApp_('DATOS', 'Indica qué categorías se sustituyen.');
  var validas = categorias_();
  s.categorias.forEach(function (c) {
    if (typeof c !== 'string' || validas.indexOf(c) < 0) throw errorApp_('DATOS', 'Categoría no válida.');
  });
  return { desde: desde, hasta: hasta, categorias: s.categorias.slice() };
}

function anularIncidenciasDeGuardias_(ids, actorId, motivo) {
  var t = tabla_('Incidencias');
  t.filtrar(function (i) { return i.estado === 'abierta' && ids[i.guardiaId]; }).forEach(function (i) {
    var fila = t.buscar('id', i.id);
    fila.estado = 'anulada';
    fila.comentario = motivo;
    fila.resueltoPor = actorId;
    fila.resueltoEn = new Date().toISOString();
    t.actualizar(fila);
  });
}
