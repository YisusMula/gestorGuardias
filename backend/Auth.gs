/**
 * Autenticación: contraseñas, sesiones, recuperación e invitaciones.
 *
 * El navegador nunca envía la contraseña: envía PBKDF2-SHA256(contraseña) (64 hex).
 * El servidor guarda HMAC-SHA256(pepper, sal + ":" + derivado). El pepper vive en Script Properties.
 */

var MSG_CREDENCIALES_ = 'Credenciales incorrectas.';
var MSG_RECUPERACION_ = 'Si los datos existen, recibirás un correo con instrucciones en unos minutos.';
var MSG_ENLACE_ = 'Enlace no válido o caducado. Solicita uno nuevo.';

// ---------- utilidades criptográficas ----------

function bytesAHex_(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function sha256Hex_(texto) {
  return bytesAHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8));
}

function hmacHex_(valor, clave) {
  return bytesAHex_(Utilities.computeHmacSha256Signature(valor, clave, Utilities.Charset.UTF_8));
}

/** 64 caracteres hex procedentes de dos UUID v4 (SecureRandom): 244 bits aleatorios. */
function tokenAleatorio_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function igualesTiempoConstante_(a, b) {
  a = String(a); b = String(b);
  var dif = a.length ^ b.length;
  var n = Math.max(a.length, b.length);
  for (var i = 0; i < n; i++) dif |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return dif === 0;
}

function pepper_() {
  var p = PropertiesService.getScriptProperties().getProperty('PEPPER');
  if (!p) throw new Error('Falta PEPPER en Script Properties. Ejecuta instalar().');
  return p;
}

function hashPassword_(sal, derivado) {
  return hmacHex_(sal + ':' + derivado, pepper_());
}

function validarDerivado_(d) {
  if (typeof d !== 'string' || !/^[0-9a-f]{64}$/.test(d)) throw errorApp_('DATOS', 'Contraseña no válida.');
  return d;
}

function normalizarIdentificador_(ident) {
  if (typeof ident !== 'string') return '';
  ident = ident.trim();
  if (ident.length > 254) return '';
  if (ident.indexOf('@') >= 0) return ident.toLowerCase();
  return normalizarColegiado_(ident);
}

function normalizarColegiado_(c) {
  return String(c || '').replace(/[\s.\-]/g, '').toUpperCase();
}

function buscarUsuarioPorIdentificador_(ident) {
  if (!ident) return null;
  var campo = ident.indexOf('@') >= 0 ? 'email' : 'colegiado';
  return tabla_('Usuarios').buscar(campo, ident);
}

function establecerPassword_(usuario, derivado) {
  usuario.passSalt = tokenAleatorio_().substring(0, 32);
  usuario.passHash = hashPassword_(usuario.passSalt, derivado);
  usuario.actualizado = new Date().toISOString();
  tabla_('Usuarios').actualizar(usuario);
}

function comprobarPassword_(usuario, derivado) {
  if (!usuario || !usuario.passHash || !usuario.passSalt) {
    hashPassword_('relleno-tiempo', derivado); // tiempo similar aunque no exista
    return false;
  }
  return igualesTiempoConstante_(hashPassword_(usuario.passSalt, derivado), usuario.passHash);
}

// ---------- limitación de intentos ----------

function contador_(clave) {
  var v = CacheService.getScriptCache().get(clave);
  return v ? parseInt(v, 10) || 0 : 0;
}

/** Suma 1 y reinicia el plazo: el bloqueo dura desde el último intento (inicio de sesión). */
function incrementar_(clave, segundos) {
  var n = contador_(clave) + 1;
  CacheService.getScriptCache().put(clave, String(n), segundos);
  return n;
}

/**
 * Suma 1 dentro de una ventana fija que empieza en el primer uso (límites de «n por minuto» o «n por hora»).
 * No renueva el plazo: si lo hiciera, un goteo lento de peticiones acabaría bloqueando para siempre.
 */
function incrementarVentana_(clave, segundos) {
  var cache = CacheService.getScriptCache();
  var ahora = Date.now();
  var partes = String(cache.get(clave) || '').split('|');
  var n = parseInt(partes[0], 10) || 0;
  var fin = Number(partes[1]) || 0;
  if (fin <= ahora) { n = 0; fin = ahora + segundos * 1000; }
  n++;
  cache.put(clave, n + '|' + fin, Math.max(1, Math.ceil((fin - ahora) / 1000)));
  return n;
}

// ---------- sesiones ----------

function crearSesion_(usuario) {
  var token = tokenAleatorio_();
  var ahora = new Date().toISOString();
  tabla_('Sesiones').insertar({ tokenHash: sha256Hex_(token), userId: usuario.id, creado: ahora, ultimoUso: ahora });
  return token;
}

function sesionCaducada_(s, ahoraMs) {
  return (ahoraMs - Date.parse(s.ultimoUso) > APP.SESION_INACTIVIDAD_MS) ||
    (ahoraMs - Date.parse(s.creado) > APP.SESION_MAX_MS) ||
    isNaN(Date.parse(s.creado));
}

/** Devuelve {usuario, sesion} o lanza error NO_AUTENTICADO. */
function autenticar_(token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw errorApp_('NO_AUTENTICADO', 'Sesión no válida. Vuelve a iniciar sesión.');
  var sesion = tabla_('Sesiones').buscar('tokenHash', sha256Hex_(token));
  var ahora = Date.now();
  if (!sesion || sesionCaducada_(sesion, ahora)) throw errorApp_('NO_AUTENTICADO', 'Sesión caducada. Vuelve a iniciar sesión.');
  var usuario = tabla_('Usuarios').buscar('id', sesion.userId);
  if (!usuario || usuario.activo !== '1') throw errorApp_('NO_AUTENTICADO', 'Sesión no válida. Vuelve a iniciar sesión.');
  if (ahora - Date.parse(sesion.ultimoUso) > APP.SESION_REFRESCO_MS) {
    sesion.ultimoUso = new Date(ahora).toISOString();
    tabla_('Sesiones').actualizar(sesion);
  }
  return { usuario: usuario, sesion: sesion };
}

/** Revoca todas las sesiones del usuario salvo (opcionalmente) una. */
function revocarSesiones_(userId, exceptoTokenHash) {
  var t = tabla_('Sesiones');
  var todas = t.todas();
  var quedan = todas.filter(function (s) { return s.userId !== userId || s.tokenHash === exceptoTokenHash; });
  if (quedan.length !== todas.length) t.reescribir(quedan);
}

/** Invalida los enlaces de recuperación/invitación pendientes de un usuario. */
function revocarEnlaces_(userId) {
  var tt = tabla_('Tokens');
  var todos = tt.todas();
  var quedan = todos.filter(function (t) { return t.userId !== userId; });
  if (quedan.length !== todos.length) tt.reescribir(quedan);
}

function limpiarCaducados_() {
  var ahora = Date.now();
  var ts = tabla_('Sesiones');
  var sesiones = ts.todas();
  var vivas = sesiones.filter(function (s) { return !sesionCaducada_(s, ahora); });
  if (vivas.length !== sesiones.length) ts.reescribir(vivas);

  var tt = tabla_('Tokens');
  var tokens = tt.todas();
  var validos = tokens.filter(function (t) { return !t.usado && Date.parse(t.expira) > ahora; });
  if (validos.length !== tokens.length) tt.reescribir(validos);
}

// ---------- enlaces de un solo uso ----------

function crearEnlace_(usuario, tipo) {
  var tt = tabla_('Tokens');
  // Invalida enlaces anteriores del mismo usuario
  var otros = tt.todas();
  var quedan = otros.filter(function (t) { return t.userId !== usuario.id; });
  if (quedan.length !== otros.length) tt.reescribir(quedan);

  var token = tokenAleatorio_();
  var ttl = tipo === 'invitacion' ? APP.INVITACION_TTL_MS : APP.RECUPERACION_TTL_MS;
  tt.insertar({
    tokenHash: sha256Hex_(token),
    userId: usuario.id,
    tipo: tipo,
    expira: new Date(Date.now() + ttl).toISOString(),
    usado: ''
  });
  var base = config_('URL_WEB', '');
  if (!base) throw new Error('Falta URL_WEB en la pestaña Config.');
  if (base.charAt(base.length - 1) !== '/') base += '/';
  return base + '#/restablecer?token=' + token + (tipo === 'invitacion' ? '&nuevo=1' : '');
}

/** Devuelve { enlace, enviado }: el envío puede fallar, p. ej. si se agota la cuota diaria de correos. */
function enviarInvitacion_(usuario) {
  var enlace = crearEnlace_(usuario, 'invitacion');
  var enviado = enviarCorreo_(usuario.email, 'Activa tu cuenta del gestor de guardias',
    '<p>Hola ' + escHtml_(usuario.nombre) + ',</p>' +
    '<p>Se ha creado tu cuenta en el gestor de guardias de <b>' + escHtml_(config_('NOMBRE_CENTRO', 'tu centro')) + '</b>.</p>' +
    '<p>Para elegir tu contraseña pulsa el siguiente enlace (válido durante 72 horas):</p>' +
    botonCorreo_(enlace, 'Activar mi cuenta') +
    '<p>Podrás entrar con tu correo' + (usuario.colegiado ? ' o con tu número de colegiado' : '') + '.</p>');
  return { enlace: enlace, enviado: enviado };
}

// ---------- acciones públicas ----------

function accionLogin_(datos) {
  var ident = normalizarIdentificador_(datos && datos.identificador);
  var derivado = validarDerivado_(datos && datos.password);
  if (!ident) throw errorApp_('CREDENCIALES', MSG_CREDENCIALES_);

  var claveIntentos = 'login:' + sha256Hex_(ident);
  var usuario = buscarUsuarioPorIdentificador_(ident);
  // El contador por usuario impide sumar intentos alternando correo y nº de colegiado
  var claveUsuario = usuario ? 'loginu:' + usuario.id : null;
  if (contador_(claveIntentos) >= APP.MAX_INTENTOS_LOGIN ||
    (claveUsuario && contador_(claveUsuario) >= APP.MAX_INTENTOS_LOGIN)) {
    throw errorApp_('BLOQUEADO', 'Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.');
  }

  var correcta = comprobarPassword_(usuario, derivado);
  if (!usuario || !correcta || usuario.activo !== '1') {
    incrementar_(claveIntentos, APP.BLOQUEO_LOGIN_S);
    if (claveUsuario) {
      incrementar_(claveUsuario, APP.BLOQUEO_LOGIN_S);
      // Solo se auditan fallos sobre cuentas existentes y con un tope global (evita vaciar la auditoría con ataques masivos)
      if (incrementarVentana_('auditfallos', 300) <= 30) auditar_(usuario.id, 'login_fallido', null);
    }
    throw errorApp_('CREDENCIALES', MSG_CREDENCIALES_);
  }

  CacheService.getScriptCache().remove(claveIntentos);
  CacheService.getScriptCache().remove(claveUsuario);
  if (tabla_('Sesiones').todas().length > 100 || tabla_('Tokens').todas().length > 50) limpiarCaducados_();
  var token = crearSesion_(usuario);
  usuario.ultimoAcceso = new Date().toISOString();
  tabla_('Usuarios').actualizar(usuario);
  auditar_(usuario.id, 'login', null);
  return { token: token, usuario: usuarioPropio_(usuario) };
}

function accionLogout_(ctx) {
  tabla_('Sesiones').eliminar(ctx.sesion);
  return { ok: true };
}

function accionYo_(ctx) {
  return usuarioPropio_(ctx.usuario);
}

function accionSolicitarRecuperacion_(datos) {
  var ident = normalizarIdentificador_(datos && datos.identificador);
  if (!ident) return { mensaje: MSG_RECUPERACION_ };
  var clave = 'recup:' + sha256Hex_(ident);
  if (incrementarVentana_(clave, 3600) > APP.MAX_RECUPERACIONES_HORA) return { mensaje: MSG_RECUPERACION_ };

  var usuario = buscarUsuarioPorIdentificador_(ident);
  if (usuario && usuario.activo === '1') {
    var tipo = usuario.passHash ? 'recuperacion' : 'invitacion';
    var enlace = crearEnlace_(usuario, tipo);
    enviarCorreo_(usuario.email, 'Restablecer tu contraseña',
      '<p>Hola ' + escHtml_(usuario.nombre) + ',</p>' +
      '<p>Hemos recibido una solicitud para restablecer tu contraseña del gestor de guardias.</p>' +
      botonCorreo_(enlace, 'Elegir nueva contraseña') +
      '<p>El enlace caduca en ' + (tipo === 'invitacion' ? '72 horas' : '60 minutos') + ' y solo puede usarse una vez.</p>' +
      '<p>Si no lo has solicitado tú, ignora este mensaje: tu contraseña no cambiará.</p>');
    auditar_(usuario.id, 'recuperacion_solicitada', null);
  } else {
    // Retardo similar al envío de un correo para no revelar si la cuenta existe
    Utilities.sleep(700 + Math.floor(Math.random() * 900));
  }
  return { mensaje: MSG_RECUPERACION_ };
}

function accionRestablecer_(datos) {
  var token = datos && datos.token;
  var derivado = validarDerivado_(datos && datos.password);
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw errorApp_('ENLACE', MSG_ENLACE_);

  var tt = tabla_('Tokens');
  var registro = tt.buscar('tokenHash', sha256Hex_(token));
  if (!registro || registro.usado || Date.parse(registro.expira) < Date.now()) throw errorApp_('ENLACE', MSG_ENLACE_);
  var usuario = tabla_('Usuarios').buscar('id', registro.userId);
  if (!usuario || usuario.activo !== '1') throw errorApp_('ENLACE', MSG_ENLACE_);

  registro.usado = new Date().toISOString();
  tt.actualizar(registro);
  establecerPassword_(usuario, derivado);
  revocarSesiones_(usuario.id, null);
  CacheService.getScriptCache().remove('login:' + sha256Hex_(usuario.email));
  if (usuario.colegiado) CacheService.getScriptCache().remove('login:' + sha256Hex_(usuario.colegiado));
  CacheService.getScriptCache().remove('loginu:' + usuario.id);
  auditar_(usuario.id, registro.tipo === 'invitacion' ? 'cuenta_activada' : 'password_restablecida', null);
  return { mensaje: 'Contraseña guardada. Ya puedes iniciar sesión.' };
}

function accionCambiarPassword_(ctx, datos) {
  var actual = validarDerivado_(datos && datos.actual);
  var nueva = validarDerivado_(datos && datos.nueva);
  var clave = 'cambiopw:' + ctx.usuario.id;
  if (contador_(clave) >= APP.MAX_INTENTOS_LOGIN) throw errorApp_('BLOQUEADO', 'Demasiados intentos. Espera 15 minutos.');
  if (!comprobarPassword_(ctx.usuario, actual)) {
    incrementar_(clave, APP.BLOQUEO_LOGIN_S);
    throw errorApp_('CREDENCIALES', 'La contraseña actual no es correcta.');
  }
  establecerPassword_(ctx.usuario, nueva);
  revocarSesiones_(ctx.usuario.id, ctx.sesion.tokenHash);
  auditar_(ctx.usuario.id, 'password_cambiada', null);
  return { mensaje: 'Contraseña actualizada.' };
}
