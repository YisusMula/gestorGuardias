/**
 * Gestión de personal. Las respuestas se construyen con listas blancas de campos.
 */

function esAdmin_(u) {
  return u.rol === 'admin' || u.rol === 'sa';
}

function nombreCompleto_(u) {
  return (u.nombre + ' ' + u.apellidos).trim();
}

/** Datos del propio usuario. */
function usuarioPropio_(u) {
  return {
    id: u.id, email: u.email, colegiado: u.colegiado, nombre: u.nombre, apellidos: u.apellidos,
    categoria: u.categoria, rol: u.rol, centro: u.centro, tipoPersonal: tipoPersonal_(u)
  };
}

/** Datos visibles para administradores (nunca hash ni sal). */
function usuarioParaAdmin_(u) {
  return {
    id: u.id, email: u.email, colegiado: u.colegiado, nombre: u.nombre, apellidos: u.apellidos,
    categoria: u.categoria, rol: u.rol, activo: u.activo === '1', centro: u.centro, tipoPersonal: tipoPersonal_(u),
    pendienteActivar: !u.passHash, ultimoAcceso: u.ultimoAcceso
  };
}

/** Datos mínimos de un compañero visibles para cualquier usuario. */
function usuarioMinimo_(u) {
  return { id: u.id, nombre: nombreCompleto_(u), categoria: u.categoria };
}

function accionUsuariosListar_(ctx) {
  return tabla_('Usuarios').todas().map(usuarioParaAdmin_).sort(function (a, b) {
    return (a.apellidos + a.nombre).localeCompare(b.apellidos + b.nombre, 'es');
  });
}

function validarDatosUsuario_(ctx, datos, existente) {
  var t = tabla_('Usuarios');
  var email = email_(datos.email);
  var colegiado = normalizarColegiado_(texto_(datos.colegiado, 'número de colegiado', 20, false));
  if (colegiado && !/^[A-Z0-9]{3,20}$/.test(colegiado)) throw errorApp_('DATOS', 'Número de colegiado no válido (solo letras y números).');
  var nombre = texto_(datos.nombre, 'nombre', 60, true);
  var apellidos = texto_(datos.apellidos, 'apellidos', 100, false);
  var categoria = texto_(datos.categoria, 'categoría', 40, true);
  if (categorias_().indexOf(categoria) < 0) throw errorApp_('DATOS', 'Categoría no válida.');
  var rol = texto_(datos.rol || (existente ? existente.rol : 'usuario'), 'rol', 10, true);
  var centro = texto_(datos.centro === undefined && existente ? existente.centro : datos.centro, 'centro', 60, false);
  var lista = centros_();
  if (centro && lista.length && lista.indexOf(centro) < 0) throw errorApp_('DATOS', 'Centro no válido.');
  var tipoPersonal = datos.tipoPersonal === undefined ? (existente ? tipoPersonal_(existente) : 'eap') : datos.tipoPersonal;
  if (!claveDe_(APP.TIPOS_PERSONAL, tipoPersonal)) throw errorApp_('DATOS', 'Tipo de personal no válido.');
  if (APP.ROLES.indexOf(rol) < 0) throw errorApp_('DATOS', 'Rol no válido.');

  if (ctx.usuario.rol !== 'sa' && rol !== 'usuario') throw errorApp_('PERMISO', 'Solo el superadministrador puede asignar roles de administración.');

  var otroEmail = t.buscar('email', email);
  if (otroEmail && (!existente || otroEmail.id !== existente.id)) throw errorApp_('DUPLICADO', 'Ya existe una persona con ese correo.');
  if (colegiado) {
    var otroCol = t.buscar('colegiado', colegiado);
    if (otroCol && (!existente || otroCol.id !== existente.id)) throw errorApp_('DUPLICADO', 'Ya existe una persona con ese número de colegiado.');
  }
  return { email: email, colegiado: colegiado, nombre: nombre, apellidos: apellidos, categoria: categoria, rol: rol,
    centro: centro, tipoPersonal: tipoPersonal };
}

function accionUsuariosCrear_(ctx, datos) {
  datos = datos || {};
  var v = validarDatosUsuario_(ctx, datos, null);
  var ahora = new Date().toISOString();
  var u = {
    id: Utilities.getUuid(), email: v.email, colegiado: v.colegiado, nombre: v.nombre, apellidos: v.apellidos,
    categoria: v.categoria, rol: v.rol, activo: '1', passSalt: '', passHash: '',
    creado: ahora, actualizado: ahora, ultimoAcceso: '', centro: v.centro, tipoPersonal: v.tipoPersonal
  };
  tabla_('Usuarios').insertar(u);
  auditar_(ctx.usuario.id, 'usuario_creado', { id: u.id, email: u.email, rol: u.rol, categoria: u.categoria });
  var creado = tabla_('Usuarios').buscar('id', u.id);
  var invitacion = enviarInvitacion_(creado);
  var resultado = usuarioParaAdmin_(creado);
  resultado.correoEnviado = invitacion.enviado;
  return resultado;
}

function accionUsuariosActualizar_(ctx, datos) {
  datos = datos || {};
  var t = tabla_('Usuarios');
  var u = t.buscar('id', id_(datos.id));
  if (!u) throw errorApp_('NO_ENCONTRADO', 'Persona no encontrada.');
  if (ctx.usuario.rol !== 'sa' && u.rol !== 'usuario') throw errorApp_('PERMISO', 'No puedes modificar cuentas de administración.');

  var v = validarDatosUsuario_(ctx, datos, u);
  if (datos.activo !== undefined && typeof datos.activo !== 'boolean') throw errorApp_('DATOS', 'Valor no válido para "activo".');
  var activo = datos.activo === undefined ? u.activo === '1' : datos.activo;
  if (u.id === ctx.usuario.id) {
    if (v.rol !== u.rol) throw errorApp_('PERMISO', 'No puedes cambiar tu propio rol.');
    if (!activo) throw errorApp_('PERMISO', 'No puedes desactivar tu propia cuenta.');
  }
  if (u.rol === 'sa' && v.rol !== 'sa') {
    var otrosSa = t.filtrar(function (x) { return x.rol === 'sa' && x.activo === '1' && x.id !== u.id; });
    if (!otrosSa.length) throw errorApp_('PERMISO', 'Debe existir al menos un superadministrador activo.');
  }

  var cambioCategoria = v.categoria !== u.categoria;
  var antes = { email: u.email, rol: u.rol, categoria: u.categoria, activo: u.activo };
  u.email = v.email; u.colegiado = v.colegiado; u.nombre = v.nombre; u.apellidos = v.apellidos;
  u.categoria = v.categoria; u.rol = v.rol; u.activo = activo ? '1' : '0'; u.centro = v.centro; u.tipoPersonal = v.tipoPersonal;
  u.actualizado = new Date().toISOString();
  t.actualizar(u);

  if (!activo || antes.email !== u.email) {
    revocarSesiones_(u.id, null);
    revocarEnlaces_(u.id);
  }
  if (!activo || cambioCategoria) anularCambiosDeUsuario_(u.id, ctx.usuario.id);
  auditar_(ctx.usuario.id, 'usuario_actualizado', { id: u.id, antes: antes, despues: { email: u.email, rol: u.rol, categoria: u.categoria, activo: u.activo } });
  return usuarioParaAdmin_(u);
}

function accionUsuariosReenviarInvitacion_(ctx, datos) {
  var u = tabla_('Usuarios').buscar('id', id_(datos && datos.id));
  if (!u) throw errorApp_('NO_ENCONTRADO', 'Persona no encontrada.');
  if (ctx.usuario.rol !== 'sa' && u.rol !== 'usuario') throw errorApp_('PERMISO', 'No puedes gestionar cuentas de administración.');
  if (u.activo !== '1') throw errorApp_('DATOS', 'La cuenta está desactivada.');
  if (!enviarInvitacion_(u).enviado) {
    throw errorApp_('CORREO', 'No se ha podido enviar el correo a ' + u.email + '. Puede haberse agotado la cuota diaria de Google: inténtalo mañana.');
  }
  auditar_(ctx.usuario.id, 'invitacion_reenviada', { id: u.id });
  return { mensaje: 'Se ha enviado un correo a ' + u.email + ' para que elija su contraseña.' };
}

/** Compañeros activos de la misma categoría (para todos) o todo el personal activo (admin). */
function accionCompanerosListar_(ctx) {
  var yo = ctx.usuario;
  return tabla_('Usuarios').filtrar(function (u) {
    return u.activo === '1' && u.id !== yo.id && (esAdmin_(yo) || u.categoria === yo.categoria);
  }).map(usuarioMinimo_).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
}

function accionAuditoriaListar_(ctx, datos) {
  var filas = tabla_('Auditoria').todas().slice(-500).reverse();
  var usuarios = {};
  tabla_('Usuarios').todas().forEach(function (u) { usuarios[u.id] = u.email; });
  return filas.map(function (f) {
    return { fecha: f.fecha, usuario: usuarios[f.userId] || f.userId, accion: f.accion, detalle: f.detalle };
  });
}
