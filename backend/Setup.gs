/**
 * Instalación inicial. Rellena SETUP y ejecuta instalar() UNA vez desde el editor de Apps Script.
 * Es seguro volver a ejecutarlo: no borra datos ni cambia el pepper existente.
 */

var SETUP = {
  NOMBRE_CENTRO: 'Centro de Salud',
  URL_WEB: 'https://TU-USUARIO.github.io/gestorGuardias/',
  EMAIL_SA: 'tu-correo@ejemplo.com',
  NOMBRE_SA: 'Superadministrador',
  CATEGORIA_SA: 'Medicina',
  // Equipos de Atención Primaria / Zonas Básicas, separados por comas en la pestaña Config (clave CENTROS).
  // Se usan para evitar coincidencias de dos profesionales del mismo EAP y categoría (Cap. IV.2). Rellénalos.
  CENTROS: []
};

function instalar() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  reiniciarCachePeticion_();

  // Se comprueba antes de escribir nada, para no guardar en Config los valores de ejemplo
  var haySa = !!libro.getSheetByName('Usuarios') &&
    tabla_('Usuarios').filtrar(function (u) { return u.rol === 'sa'; }).length > 0;
  var email = SETUP.EMAIL_SA.trim().toLowerCase();
  if (!haySa) {
    if (email.indexOf('@ejemplo.com') > 0) throw new Error('Rellena SETUP.EMAIL_SA con tu correo antes de ejecutar instalar().');
    if (SETUP.URL_WEB.indexOf('TU-USUARIO') >= 0) throw new Error('Rellena SETUP.URL_WEB con la dirección de tu web antes de ejecutar instalar().');
  }

  Object.keys(APP.HOJAS).forEach(function (nombre) {
    var h = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
    var cab = APP.HOJAS[nombre];
    h.getRange(1, 1, h.getMaxRows(), cab.length).setNumberFormat('@');
    h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
    h.setFrozenRows(1);
  });

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', tokenAleatorio_() + tokenAleatorio_());

  var cfg = tabla_('Config');
  function fijar(clave, valor) {
    var f = cfg.buscar('clave', clave);
    if (!f) cfg.insertar({ clave: clave, valor: valor });
    else if (f.valor.indexOf('TU-USUARIO') >= 0) { f.valor = valor; cfg.actualizar(f); } // valor de ejemplo de un intento anterior
  }
  fijar('NOMBRE_CENTRO', SETUP.NOMBRE_CENTRO);
  fijar('URL_WEB', SETUP.URL_WEB);
  fijar('CATEGORIAS', APP.CATEGORIAS_POR_DEFECTO.join(','));
  fijar('CENTROS', SETUP.CENTROS.join(','));
  Object.keys(APP.REGLAS_POR_DEFECTO).forEach(function (k) { fijar(k, APP.REGLAS_POR_DEFECTO[k]); });

  var festivos = tabla_('Festivos');
  if (!festivos.todas().length) {
    var anio = new Date().getFullYear();
    [anio, anio + 1].forEach(function (a) { festivosNacionales_(a).forEach(function (f) { festivos.insertar(f); }); });
  }

  var tipos = tabla_('TiposGuardia');
  if (!tipos.todas().length) {
    // Instrucción 1-2027, Cap. II: laborables 15:00–08:00 (17 h); sábados, domingos y festivos 08:00–08:00 (24 h)
    [
      { nombre: 'Laborable 17 h', horaInicio: '15:00', duracionHoras: '17', color: '#0f766e', categorias: '', dias: 'laborable' },
      { nombre: 'Festivo 24 h', horaInicio: '08:00', duracionHoras: '24', color: '#7c3aed', categorias: '', dias: 'festivo' }
    ].forEach(function (t) { t.id = Utilities.getUuid(); t.activo = '1'; tipos.insertar(t); });
  }

  var usuarios = tabla_('Usuarios');
  if (!haySa) {
    var ahora = new Date().toISOString();
    var sa = {
      id: Utilities.getUuid(), email: email, colegiado: '', nombre: SETUP.NOMBRE_SA, apellidos: '',
      categoria: SETUP.CATEGORIA_SA, rol: 'sa', activo: '1', passSalt: '', passHash: '',
      creado: ahora, actualizado: ahora, ultimoAcceso: '', centro: '', tipoPersonal: 'ninguno'
    };
    usuarios.insertar(sa);
    var invitacion = enviarInvitacion_(usuarios.buscar('id', sa.id));
    auditar_('', 'instalacion', { sa: email });
    Logger.log('Superadministrador creado. ' + (invitacion.enviado ? 'Se ha enviado un correo a ' : 'NO se ha podido enviar el correo a ') + email + '.');
    Logger.log('Si no llega, usa este enlace (válido 72 h, NO lo compartas): ' + invitacion.enlace);
  } else {
    Logger.log('Instalación revisada. Ya existe un superadministrador.');
  }
  SpreadsheetApp.flush();
}

/**
 * Emergencia: genera un enlace para que el superadministrador recupere el acceso.
 * Se muestra solo en el registro de ejecución (visible únicamente para el propietario del script).
 */
function enlaceRecuperacionSuperadmin() {
  reiniciarCachePeticion_();
  var sa = tabla_('Usuarios').filtrar(function (u) { return u.rol === 'sa' && u.activo === '1'; })[0];
  if (!sa) throw new Error('No hay superadministrador activo.');
  Logger.log('Enlace (válido 60 min, NO lo compartas): ' + crearEnlace_(sa, 'recuperacion'));
}
