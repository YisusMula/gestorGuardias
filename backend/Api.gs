/**
 * Punto de entrada HTTP (Web App). Un único POST con {accion, token, datos}.
 * Nivel de acceso por acción: publico | usuario | admin | sa.
 */

/** Se construye bajo demanda: en Apps Script los archivos se cargan en orden y las funciones de otros archivos aún no existen al cargar éste. */
function rutas_() {
  return {
    'config.publica': { acceso: 'publico', fn: function () {
      return { nombreCentro: config_('NOMBRE_CENTRO', 'Centro de salud'), version: APP.VERSION };
    } },
    'auth.login': { acceso: 'publico', fn: function (ctx, d) { return accionLogin_(d); } },
    'auth.solicitarRecuperacion': { acceso: 'publico', fn: function (ctx, d) { return accionSolicitarRecuperacion_(d); } },
    'auth.restablecer': { acceso: 'publico', fn: function (ctx, d) { return accionRestablecer_(d); } },

    'auth.logout': { acceso: 'usuario', fn: accionLogout_ },
    'auth.yo': { acceso: 'usuario', fn: accionYo_ },
    'auth.cambiarPassword': { acceso: 'usuario', fn: accionCambiarPassword_ },
    'config.datos': { acceso: 'usuario', fn: function () {
      var R = reglas_();
      return {
        categorias: categorias_(), centros: centros_(), tipos: accionTiposListar_(), festivos: accionFestivosListar_(),
        periodos: accionPeriodosListar_(), tiposPersonal: APP.TIPOS_PERSONAL, causasIncidencia: APP.CAUSAS_INCIDENCIA,
        reglas: { permitirCesiones: R.permitirCesiones, permutaMismaDuracion: R.permutaMismaDuracion, descansoHoras: R.descansoHoras,
          limiteEap: R.limiteEap, limiteEapAmpliado: R.limiteEapAmpliado, limiteAcAnual: R.limiteAcAnual, acMinMes: R.acMinMes, acMaxMes: R.acMaxMes,
          guardiasTrimestreLibranza: R.guardiasTrimestreLibranza, festivosLibranzaAnual: R.festivosLibranzaAnual }
      };
    } },

    'guardias.listar': { acceso: 'usuario', fn: accionGuardiasListar_ },
    'guardias.crear': { acceso: 'admin', fn: accionGuardiasCrear_ },
    'guardias.actualizar': { acceso: 'admin', fn: accionGuardiasActualizar_ },
    'guardias.eliminar': { acceso: 'admin', fn: accionGuardiasEliminar_ },
    'guardias.candidatos': { acceso: 'admin', fn: accionGuardiasCandidatos_ },
    'guardias.importar': { acceso: 'admin', fn: accionGuardiasImportar_ },

    'incidencias.listar': { acceso: 'usuario', fn: accionIncidenciasListar_ },
    'incidencias.crear': { acceso: 'usuario', fn: accionIncidenciasCrear_ },
    'incidencias.resolver': { acceso: 'admin', fn: accionIncidenciasResolver_ },

    'computo.resumen': { acceso: 'usuario', fn: accionComputo_ },

    'festivos.guardar': { acceso: 'admin', fn: accionFestivosGuardar_ },
    'festivos.eliminar': { acceso: 'admin', fn: accionFestivosEliminar_ },
    'festivos.nacionales': { acceso: 'admin', fn: accionFestivosNacionales_ },
    'limites.listar': { acceso: 'admin', fn: accionLimitesListar_ },
    'limites.guardar': { acceso: 'admin', fn: accionLimitesGuardar_ },
    'periodos.guardar': { acceso: 'admin', fn: accionPeriodosGuardar_ },
    'periodos.publicar': { acceso: 'admin', fn: accionPeriodosPublicar_ },
    'periodos.eliminar': { acceso: 'admin', fn: accionPeriodosEliminar_ },
    'periodos.autocompletar': { acceso: 'admin', fn: accionPeriodosAutocompletar_ },

    'companeros.listar': { acceso: 'usuario', fn: accionCompanerosListar_ },
    'companeros.guardias': { acceso: 'usuario', fn: accionCompanerosGuardias_ },

    'cambios.listar': { acceso: 'usuario', fn: accionCambiosListar_ },
    'cambios.crear': { acceso: 'usuario', fn: accionCambiosCrear_ },
    'cambios.responder': { acceso: 'usuario', fn: accionCambiosResponder_ },
    'cambios.cancelar': { acceso: 'usuario', fn: accionCambiosCancelar_ },
    'cambios.resolver': { acceso: 'admin', fn: accionCambiosResolver_ },

    'usuarios.listar': { acceso: 'admin', fn: accionUsuariosListar_ },
    'usuarios.crear': { acceso: 'admin', fn: accionUsuariosCrear_ },
    'usuarios.actualizar': { acceso: 'admin', fn: accionUsuariosActualizar_ },
    'usuarios.reenviarInvitacion': { acceso: 'admin', fn: accionUsuariosReenviarInvitacion_ },

    'tipos.guardar': { acceso: 'sa', fn: accionTiposGuardar_ },
    'tipos.eliminar': { acceso: 'sa', fn: accionTiposEliminar_ },
    'auditoria.listar': { acceso: 'sa', fn: accionAuditoriaListar_ }
  };
}

function respuestaJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return respuestaJson_({ ok: true, datos: { servicio: 'gestor-guardias', version: APP.VERSION } });
}

function doPost(e) {
  return respuestaJson_(procesarPeticion_(e && e.postData ? e.postData.contents : ''));
}

/** Lógica separada de doPost para poder probarla. Devuelve siempre un objeto serializable. */
function procesarPeticion_(cuerpo) {
  reiniciarCachePeticion_();
  var lock = null;
  try {
    if (typeof cuerpo !== 'string' || !cuerpo || cuerpo.length > APP.MAX_CUERPO_IMPORTACION_BYTES) {
      throw errorApp_('PETICION', 'Petición no válida.');
    }
    var peticion;
    try { peticion = JSON.parse(cuerpo); } catch (x) { throw errorApp_('PETICION', 'Petición no válida.'); }
    // Solo la importación de cuadrantes admite cuerpos grandes
    if (cuerpo.length > APP.MAX_CUERPO_BYTES && !(peticion && peticion.accion === 'guardias.importar')) {
      throw errorApp_('PETICION', 'Petición no válida.');
    }
    if (!peticion || typeof peticion !== 'object' || typeof peticion.accion !== 'string' ||
      !Object.prototype.hasOwnProperty.call(rutas_(), peticion.accion)) {
      throw errorApp_('PETICION', 'Acción desconocida.');
    }
    var datos = peticion.datos;
    if (datos !== undefined && (datos === null || typeof datos !== 'object' || Array.isArray(datos))) {
      throw errorApp_('PETICION', 'Datos no válidos.');
    }
    var ruta = rutas_()[peticion.accion];

    if (ruta.acceso === 'publico' && peticion.accion !== 'config.publica') {
      // Frena inundaciones anónimas antes de ocupar el bloqueo global
      if (incrementarVentana_('publicas', 60) > 120) throw errorApp_('OCUPADO', 'Demasiadas peticiones. Inténtalo de nuevo en un minuto.');
    }
    lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) throw errorApp_('OCUPADO', 'El servidor está ocupado. Inténtalo de nuevo en unos segundos.');

    var ctx = { usuario: null, sesion: null };
    if (ruta.acceso !== 'publico') {
      var a = autenticar_(peticion.token);
      ctx.usuario = a.usuario;
      ctx.sesion = a.sesion;
      if (ruta.acceso === 'admin' && !esAdmin_(ctx.usuario)) throw errorApp_('PERMISO', 'No tienes permiso para esta acción.');
      if (ruta.acceso === 'sa' && ctx.usuario.rol !== 'sa') throw errorApp_('PERMISO', 'No tienes permiso para esta acción.');
    }
    var resultado = ruta.fn(ctx, datos || {});
    SpreadsheetApp.flush();
    return { ok: true, datos: resultado === undefined ? null : resultado };
  } catch (e) {
    if (e && e.esApp) return { ok: false, error: { codigo: e.codigo, mensaje: e.message } };
    try { console.error('Error interno: ' + (e && e.stack ? e.stack : e)); } catch (x) { /* sin consola */ }
    return { ok: false, error: { codigo: 'INTERNO', mensaje: 'Se ha producido un error inesperado. Inténtalo de nuevo.' } };
  } finally {
    if (lock) { try { lock.releaseLock(); } catch (x) { /* nada */ } }
  }
}
