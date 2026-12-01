/**
 * Instalación inicial. Rellena SETUP y ejecuta instalar() UNA vez desde el editor de Apps Script.
 * Es seguro volver a ejecutarlo: no borra datos ni cambia el pepper existente.
 */

var SETUP = {
  NOMBRE_CENTRO: 'Centro de Salud',
  URL_WEB: 'https://TU-USUARIO.github.io/gestorGuardias/',
  EMAIL_SA: 'tu-correo@ejemplo.com',
  NOMBRE_SA: 'Superadministrador',
  CATEGORIA_SA: 'Medicina'
};

function instalar() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  reiniciarCachePeticion_();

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
  }
  fijar('NOMBRE_CENTRO', SETUP.NOMBRE_CENTRO);
  fijar('URL_WEB', SETUP.URL_WEB);
  fijar('CATEGORIAS', APP.CATEGORIAS_POR_DEFECTO.join(','));

  var tipos = tabla_('TiposGuardia');
  if (!tipos.todas().length) {
    [
      { nombre: 'Guardia 24 h', horaInicio: '08:00', duracionHoras: '24', color: '#0f766e', categorias: 'Medicina' },
      { nombre: 'Día 12 h', horaInicio: '08:00', duracionHoras: '12', color: '#2563eb', categorias: 'Enfermería|Celador|TES' },
      { nombre: 'Noche 12 h', horaInicio: '20:00', duracionHoras: '12', color: '#7c3aed', categorias: 'Enfermería|Celador|TES' }
    ].forEach(function (t) { t.id = Utilities.getUuid(); t.activo = '1'; tipos.insertar(t); });
  }

  var usuarios = tabla_('Usuarios');
  var hayAdmin = usuarios.filtrar(function (u) { return u.rol === 'sa'; }).length > 0;
  if (!hayAdmin) {
    var email = SETUP.EMAIL_SA.trim().toLowerCase();
    if (email.indexOf('@ejemplo.com') > 0) throw new Error('Rellena SETUP.EMAIL_SA con tu correo antes de ejecutar instalar().');
    var ahora = new Date().toISOString();
    var sa = {
      id: Utilities.getUuid(), email: email, colegiado: '', nombre: SETUP.NOMBRE_SA, apellidos: '',
      categoria: SETUP.CATEGORIA_SA, rol: 'sa', activo: '1', passSalt: '', passHash: '',
      creado: ahora, actualizado: ahora, ultimoAcceso: ''
    };
    usuarios.insertar(sa);
    var enlace = enviarInvitacion_(usuarios.buscar('id', sa.id));
    auditar_('', 'instalacion', { sa: email });
    Logger.log('Superadministrador creado. Se ha enviado un correo a ' + email + '.');
    Logger.log('Si no llega, usa este enlace (válido 72 h, NO lo compartas): ' + enlace);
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
