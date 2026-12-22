/**
 * Reglas de la Instrucción 1-2027 de Atención Continuada (Departamento de Salud de Elda)
 * y funciones de planificación asociadas. Ver openspec/changes/normativa-ac-elda/proposal.md.
 */

// ===================== utilidades de fechas y horas =====================

function horasGuardia_(g) {
  return (Date.parse(g.fin + ':00Z') - Date.parse(g.inicio + ':00Z')) / 3600000;
}

function horasEntre_(desde, hasta) {
  return (Date.parse(hasta + ':00Z') - Date.parse(desde + ':00Z')) / 3600000;
}

function diaSemana_(fecha) {
  var p = fecha.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); // 0 = domingo
}

function trimestre_(fecha) {
  return Math.floor((Number(fecha.substring(5, 7)) - 1) / 3) + 1;
}

/** Pascua (algoritmo gregoriano anónimo). Devuelve 'YYYY-MM-DD'. */
function domingoPascua_(anio) {
  var a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4;
  var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  var mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return anio + '-' + (mes < 10 ? '0' : '') + mes + '-' + (dia < 10 ? '0' : '') + dia;
}

/** Festivos nacionales de fecha fija + Viernes Santo. Los autonómicos y locales se añaden a mano. */
function festivosNacionales_(anio) {
  var fijos = [['01-01', 'Año Nuevo'], ['01-06', 'Epifanía del Señor'], ['05-01', 'Fiesta del Trabajo'],
    ['08-15', 'Asunción de la Virgen'], ['10-12', 'Fiesta Nacional de España'], ['11-01', 'Todos los Santos'],
    ['12-06', 'Día de la Constitución'], ['12-08', 'Inmaculada Concepción'], ['12-25', 'Natividad del Señor']];
  var lista = fijos.map(function (f) { return { fecha: anio + '-' + f[0], nombre: f[1] }; });
  lista.push({ fecha: sumarDias_(domingoPascua_(anio), -2), nombre: 'Viernes Santo' });
  return lista;
}

// ===================== contexto de reglas (índices en memoria) =====================

/** Carga una vez por petición todo lo necesario para evaluar reglas. */
function contextoReglas_() {
  var rc = { usuarios: {}, tipos: {}, porUsuario: {}, festivos: {}, limites: {}, periodos: [], reglas: reglas_() };
  tabla_('Usuarios').todas().forEach(function (u) { rc.usuarios[u.id] = u; });
  tabla_('TiposGuardia').todas().forEach(function (t) { rc.tipos[t.id] = t; });
  tabla_('Guardias').todas().forEach(function (g) { (rc.porUsuario[g.userId] = rc.porUsuario[g.userId] || []).push(g); });
  tabla_('Festivos').todas().forEach(function (f) { rc.festivos[f.fecha] = f.nombre; });
  tabla_('Limites').todas().forEach(function (l) { rc.limites[l.userId + '|' + l.anio] = l; });
  rc.periodos = tabla_('Periodos').todas();
  return rc;
}

function tipoPersonal_(u) {
  return claveDe_(APP.TIPOS_PERSONAL, u.tipoPersonal) ? u.tipoPersonal : 'eap';
}

/** 'festivo' para sábados, domingos y festivos; 'laborable' en otro caso (Cap. II). */
function tipoDia_(rc, fecha) {
  var d = diaSemana_(fecha);
  return (d === 0 || d === 6 || rc.festivos[fecha]) ? 'festivo' : 'laborable';
}

/** Domingo o festivo (cuenta para la libranza adicional, Cap. IV.3). */
function esDomingoOFestivo_(rc, fecha) {
  return diaSemana_(fecha) === 0 || !!rc.festivos[fecha];
}

function diasTipo_(t) {
  return t.dias === 'laborable' || t.dias === 'festivo' ? t.dias : 'todos';
}

function categoriasTipo_(t) {
  return t.categorias ? t.categorias.split('|') : [];
}

/** Tipo de guardia que corresponde a una fecha y categoría (el primero activo que encaje). */
function tipoParaFecha_(rc, fecha, categoria) {
  var dia = tipoDia_(rc, fecha);
  var ids = Object.keys(rc.tipos);
  var mejor = null;
  for (var i = 0; i < ids.length; i++) {
    var t = rc.tipos[ids[i]];
    if (t.activo !== '1') continue;
    var cats = categoriasTipo_(t);
    if (cats.length && cats.indexOf(categoria) < 0) continue;
    var dt = diasTipo_(t);
    if (dt === dia) return t;
    if (dt === 'todos' && !mejor) mejor = t;
  }
  return mejor;
}

/** Límite anual de horas (Cap. III). null = sin límite (residentes: lo fija la Unidad Docente). */
function limiteAnual_(rc, u, anio) {
  var tp = tipoPersonal_(u);
  if (tp === 'residente' || tp === 'ninguno') return null;
  if (tp === 'ac') return rc.reglas.limiteAcAnual;
  var l = rc.limites[u.id + '|' + anio];
  var ampliado = l && Number(l.horasMax);
  if (ampliado && ampliado > rc.reglas.limiteEap) return Math.min(ampliado, rc.reglas.limiteEapAmpliado);
  return rc.reglas.limiteEap;
}

function exento_(rc, userId, anio) {
  var l = rc.limites[userId + '|' + anio];
  return !!(l && l.exento === '1');
}

/** Periodo en borrador que contiene la fecha (guardia provisional, Cap. I). */
function periodoBorrador_(rc, fecha) {
  for (var i = 0; i < rc.periodos.length; i++) {
    var p = rc.periodos[i];
    if (p.estado !== 'publicado' && fecha >= p.desde && fecha <= p.hasta) return p;
  }
  return null;
}

function guardiasDe_(rc, userId, ignorar) {
  return (rc.porUsuario[userId] || []).filter(function (g) { return ignorar.indexOf(g.id) < 0; });
}

function sumaHoras_(lista, filtro) {
  return lista.filter(filtro).reduce(function (s, g) { return s + horasGuardia_(g); }, 0);
}

function redondear_(n) {
  return Math.round(n * 10) / 10;
}

// ===================== motor de reglas =====================

/**
 * Evalúa si la guardia g (con inicio, fin, fecha, tipoId) puede asignarse a userId.
 * opciones.ignorar: ids de guardias que no cuentan (la propia guardia, o las que se permutan).
 * opciones.extra: otras guardias que esa persona recibirá a la vez (permutas).
 * Devuelve { errores: [texto], avisos: [texto] }. Los avisos necesitan autorización expresa.
 */
function evaluarAsignacion_(rc, userId, g, opciones) {
  opciones = opciones || {};
  var ignorar = opciones.ignorar || [];
  var res = { errores: [], avisos: [] };
  var R = rc.reglas;
  var u = rc.usuarios[userId];
  if (!u || u.activo !== '1') { res.errores.push('La persona no existe o está desactivada.'); return res; }
  var nombre = nombreCompleto_(u);
  var anio = g.inicio.substring(0, 4);
  var tipo = rc.tipos[g.tipoId];
  var tp = tipoPersonal_(u);
  if (tp === 'ninguno') { res.errores.push(nombre + ' está registrado como personal que no realiza guardias.'); return res; }

  // Tipo de guardia: categoría y tipo de día (Cap. II)
  if (tipo) {
    var cats = categoriasTipo_(tipo);
    if (cats.length && cats.indexOf(u.categoria) < 0) {
      res.errores.push('El tipo «' + tipo.nombre + '» no está disponible para la categoría ' + u.categoria + '.');
    }
    var dt = diasTipo_(tipo);
    var dia = tipoDia_(rc, g.fecha);
    if (dt !== 'todos' && dt !== dia) {
      res.errores.push(dia === 'festivo'
        ? 'El ' + formatoLegible_(g.fecha + 'T00:00').substring(0, 10) + ' es sábado, domingo o festivo: corresponde la guardia de 24 h (08:00–08:00).'
        : 'El ' + formatoLegible_(g.fecha + 'T00:00').substring(0, 10) + ' es laborable: corresponde la guardia de 15:00 a 08:00.');
    }
  }

  // Exención por edad (Cap. VIII)
  if (exento_(rc, userId, anio)) res.errores.push(nombre + ' tiene concedida la exención de guardias en ' + anio + '.');

  var propias = guardiasDe_(rc, userId, ignorar).concat(opciones.extra || []);

  // Solapamiento y descanso obligatorio (Cap. IV.1)
  for (var i = 0; i < propias.length; i++) {
    var h = propias[i];
    if (h.inicio < g.fin && g.inicio < h.fin) {
      res.errores.push(nombre + ' ya tiene una guardia que se solapa (' + formatoLegible_(h.inicio) + ').');
      continue;
    }
    var hueco = h.fin <= g.inicio ? horasEntre_(h.fin, g.inicio) : horasEntre_(g.fin, h.inicio);
    if (hueco < R.descansoHoras) {
      res.errores.push(nombre + ' no tendría el descanso obligatorio de ' + R.descansoHoras +
        ' h respecto a su guardia del ' + formatoLegible_(h.inicio) + '.');
    }
  }

  // Límite anual (Cap. III)
  var limite = limiteAnual_(rc, u, anio);
  if (limite !== null) {
    var horasAnio = sumaHoras_(propias, function (x) { return x.inicio.substring(0, 4) === anio; }) + horasGuardia_(g);
    if (horasAnio > limite) {
      res.errores.push(nombre + ' superaría el máximo anual de ' + limite + ' h en ' + anio + ' (llevaría ' + redondear_(horasAnio) + ' h).' +
        (tp === 'eap' && limite < R.limiteEapAmpliado ? ' La ampliación voluntaria hasta ' + R.limiteEapAmpliado + ' h debe registrarla administración.' : ''));
    }
  }

  // Contratos de AC: máximo mensual (Cap. III)
  if (tp === 'ac') {
    var mes = g.inicio.substring(0, 7);
    var horasMes = sumaHoras_(propias, function (x) { return x.inicio.substring(0, 7) === mes; }) + horasGuardia_(g);
    if (horasMes > R.acMaxMes) {
      res.errores.push(nombre + ' superaría el máximo mensual de ' + R.acMaxMes + ' h de su contrato de AC (llevaría ' + redondear_(horasMes) + ' h).');
    }
  }

  // Otros profesionales en el mismo turno
  var ids = Object.keys(rc.usuarios);
  var supervisado = false;
  for (var j = 0; j < ids.length; j++) {
    var o = rc.usuarios[ids[j]];
    var tpo = tipoPersonal_(o);
    if (o.id === userId || o.activo !== '1' || o.categoria !== u.categoria || tpo === 'residente' || tpo === 'ninguno') continue;
    var solapa = guardiasDe_(rc, o.id, ignorar).concat(opciones.extrasDe && opciones.extrasDe[o.id] || [])
      .filter(function (x) { return x.inicio < g.fin && g.inicio < x.fin; });
    if (!solapa.length) continue;
    supervisado = true;
    // Coincidencia de dos profesionales del mismo EAP y categoría (Cap. IV.2)
    if (R.evitarCoincidenciaCentro && tp !== 'residente' && u.centro && o.centro === u.centro) {
      res.avisos.push('Coincide con ' + nombreCompleto_(o) + ' (mismo EAP «' + u.centro + '» y categoría): generaría dos libranzas simultáneas.');
    }
  }
  // Residentes: nunca personal estructural (Cap. VII)
  if (tp === 'residente' && !supervisado) {
    res.errores.push('Un residente (MIR/EIR) no es personal estructural: necesita un profesional de plantilla de ' + u.categoria + ' de guardia en el mismo turno.');
  }
  return res;
}

/** Lanza error si hay incumplimientos; si solo hay avisos, exige autorización expresa con motivo. Devuelve el motivo. */
function exigirReglas_(ev, datos, esAdmin) {
  if (ev.errores.length) throw errorApp_('REGLAS', ev.errores.join(' '));
  if (!ev.avisos.length) return '';
  if (!esAdmin || !booleano_(datos && datos.autorizarExcepcion)) {
    throw errorApp_('REQUIERE_AUTORIZACION', ev.avisos.join(' ') +
      ' Solo puede hacerse excepcionalmente con la conformidad del Jefe de Zona Básica.');
  }
  return texto_(datos.motivoExcepcion, 'motivo de la autorización', 200, true);
}

// ===================== festivos =====================

function accionFestivosListar_(ctx, datos) {
  return tabla_('Festivos').todas().map(function (f) { return { fecha: f.fecha, nombre: f.nombre }; })
    .sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
}

function accionFestivosGuardar_(ctx, datos) {
  var fecha = fecha_(datos.fecha);
  var nombre = texto_(datos.nombre, 'nombre', 80, true);
  var t = tabla_('Festivos');
  var f = t.buscar('fecha', fecha);
  if (f) { f.nombre = nombre; t.actualizar(f); } else t.insertar({ fecha: fecha, nombre: nombre });
  auditar_(ctx.usuario.id, 'festivo_guardado', { fecha: fecha, nombre: nombre });
  return { fecha: fecha, nombre: nombre };
}

function accionFestivosEliminar_(ctx, datos) {
  var t = tabla_('Festivos');
  var f = t.buscar('fecha', fecha_(datos.fecha));
  if (!f) throw errorApp_('NO_ENCONTRADO', 'Festivo no encontrado.');
  t.eliminar(f);
  auditar_(ctx.usuario.id, 'festivo_eliminado', { fecha: f.fecha });
  return { ok: true };
}

/** Añade los festivos nacionales de un año (no duplica). */
function accionFestivosNacionales_(ctx, datos) {
  var anio = Number(datos.anio);
  if (!(anio >= 2020 && anio <= 2100)) throw errorApp_('DATOS', 'Año no válido.');
  var t = tabla_('Festivos');
  var n = 0;
  festivosNacionales_(anio).forEach(function (f) {
    if (!t.buscar('fecha', f.fecha)) { t.insertar(f); n++; }
  });
  auditar_(ctx.usuario.id, 'festivos_nacionales', { anio: anio, nuevos: n });
  return { anadidos: n };
}

// ===================== límites anuales y exenciones =====================

function accionLimitesListar_(ctx, datos) {
  var anio = String(Number(datos.anio));
  if (!/^\d{4}$/.test(anio)) throw errorApp_('DATOS', 'Año no válido.');
  return tabla_('Limites').filtrar(function (l) { return l.anio === anio; }).map(function (l) {
    return { userId: l.userId, anio: l.anio, horasMax: l.horasMax ? Number(l.horasMax) : null, exento: l.exento === '1', nota: l.nota };
  });
}

function accionLimitesGuardar_(ctx, datos) {
  var u = tabla_('Usuarios').buscar('id', id_(datos.userId, 'persona'));
  if (!u) throw errorApp_('NO_ENCONTRADO', 'Persona no encontrada.');
  var anio = String(Number(datos.anio));
  if (!/^\d{4}$/.test(anio)) throw errorApp_('DATOS', 'Año no válido.');
  var R = reglas_();
  var horasMax = '';
  if (datos.horasMax !== undefined && datos.horasMax !== null && datos.horasMax !== '') {
    var h = Number(datos.horasMax);
    if (tipoPersonal_(u) !== 'eap') throw errorApp_('DATOS', 'La ampliación de horas solo se aplica al personal de EAP.');
    if (!(h >= R.limiteEap && h <= R.limiteEapAmpliado)) {
      throw errorApp_('DATOS', 'La ampliación debe estar entre ' + R.limiteEap + ' y ' + R.limiteEapAmpliado + ' h anuales.');
    }
    horasMax = String(Math.round(h));
  }
  if (datos.exento !== undefined && typeof datos.exento !== 'boolean') throw errorApp_('DATOS', 'Valor no válido para «exento».');
  var exento = datos.exento === true;
  var nota = texto_(datos.nota, 'nota', 200, false);
  var t = tabla_('Limites');
  var fila = t.filtrar(function (l) { return l.userId === u.id && l.anio === anio; })[0];
  if (!horasMax && !exento && !nota) {
    if (fila) t.eliminar(fila);
  } else if (fila) {
    fila.horasMax = horasMax; fila.exento = exento ? '1' : ''; fila.nota = nota; t.actualizar(fila);
  } else {
    t.insertar({ userId: u.id, anio: anio, horasMax: horasMax, exento: exento ? '1' : '', nota: nota });
  }
  auditar_(ctx.usuario.id, 'limite_guardado', { userId: u.id, anio: anio, horasMax: horasMax, exento: exento });
  return { userId: u.id, anio: anio, horasMax: horasMax ? Number(horasMax) : null, exento: exento, nota: nota };
}

// ===================== periodos de planificación (Cap. I) =====================

function periodoParaCliente_(p) {
  return { id: p.id, nombre: p.nombre, desde: p.desde, hasta: p.hasta, estado: p.estado === 'publicado' ? 'publicado' : 'borrador',
    fechaLimite: p.fechaLimite, publicadoEn: p.publicadoEn };
}

function accionPeriodosListar_() {
  return tabla_('Periodos').todas().map(periodoParaCliente_).sort(function (a, b) { return a.desde < b.desde ? -1 : 1; });
}

function accionPeriodosGuardar_(ctx, datos) {
  var nombre = texto_(datos.nombre, 'nombre', 80, true);
  var desde = fecha_(datos.desde, 'desde'), hasta = fecha_(datos.hasta, 'hasta');
  if (hasta < desde || diasEntre_(desde, hasta) > 366) throw errorApp_('DATOS', 'Rango de fechas no válido.');
  var fechaLimite = datos.fechaLimite ? fecha_(datos.fechaLimite, 'fecha límite') : '';
  var t = tabla_('Periodos');
  var otros = t.filtrar(function (p) { return p.id !== datos.id && desde <= p.hasta && p.desde <= hasta; });
  if (otros.length) throw errorApp_('DATOS', 'Se solapa con el periodo «' + otros[0].nombre + '».');
  var p;
  if (datos.id) {
    p = t.buscar('id', id_(datos.id));
    if (!p) throw errorApp_('NO_ENCONTRADO', 'Periodo no encontrado.');
  } else {
    p = { id: Utilities.getUuid(), estado: 'borrador', publicadoEn: '', publicadoPor: '' };
  }
  p.nombre = nombre; p.desde = desde; p.hasta = hasta; p.fechaLimite = fechaLimite;
  if (p._fila) t.actualizar(p); else t.insertar(p);
  auditar_(ctx.usuario.id, datos.id ? 'periodo_actualizado' : 'periodo_creado', { id: p.id, nombre: nombre, desde: desde, hasta: hasta });
  return periodoParaCliente_(p);
}

function accionPeriodosPublicar_(ctx, datos) {
  var t = tabla_('Periodos');
  var p = t.buscar('id', id_(datos.id));
  if (!p) throw errorApp_('NO_ENCONTRADO', 'Periodo no encontrado.');
  var publicar = datos.publicar !== false;
  p.estado = publicar ? 'publicado' : 'borrador';
  p.publicadoEn = publicar ? new Date().toISOString() : '';
  p.publicadoPor = publicar ? ctx.usuario.id : '';
  t.actualizar(p);
  auditar_(ctx.usuario.id, publicar ? 'periodo_publicado' : 'periodo_despublicado', { id: p.id, nombre: p.nombre });
  var correoEnviado = true;
  if (publicar) {
    var destinatarios = tabla_('Usuarios').filtrar(function (u) { return u.activo === '1' && u.passHash; }).map(function (u) { return u.email; });
    if (destinatarios.length) {
      correoEnviado = enviarCorreo_(ctx.usuario.email, 'Cuadrante definitivo publicado: ' + p.nombre,
        '<p>Se ha publicado el cuadrante definitivo de guardias <b>' + escHtml_(p.nombre) + '</b> (' +
        escHtml_(formatoLegible_(p.desde + 'T00:00').substring(0, 10)) + ' – ' + escHtml_(formatoLegible_(p.hasta + 'T00:00').substring(0, 10)) + ').</p>' +
        '<p>Desde ahora los cambios solo pueden hacerse mediante permuta entre profesionales, con aprobación de la supervisión.</p>' +
        botonCorreo_(urlWeb_('#/calendario'), 'Ver mis guardias'), destinatarios);
    }
  }
  var resultado = periodoParaCliente_(p);
  resultado.correoEnviado = correoEnviado;
  return resultado;
}

function accionPeriodosEliminar_(ctx, datos) {
  var t = tabla_('Periodos');
  var p = t.buscar('id', id_(datos.id));
  if (!p) throw errorApp_('NO_ENCONTRADO', 'Periodo no encontrado.');
  if (p.estado === 'publicado') throw errorApp_('ESTADO', 'Un cuadrante publicado no se puede eliminar; vuelve a ponerlo en borrador primero.');
  t.eliminar(p);
  auditar_(ctx.usuario.id, 'periodo_eliminado', { id: p.id, nombre: p.nombre });
  return { ok: true };
}

/**
 * Genera la propuesta de cuadrante de un periodo en borrador: para cada día y categoría sin guardia,
 * asigna a la persona válida con menos horas en el año (equidad), sin incumplir ninguna regla ni aviso.
 */
function accionPeriodosAutocompletar_(ctx, datos) {
  var p = tabla_('Periodos').buscar('id', id_(datos.id));
  if (!p) throw errorApp_('NO_ENCONTRADO', 'Periodo no encontrado.');
  if (p.estado === 'publicado') throw errorApp_('ESTADO', 'Solo se puede generar la propuesta de un periodo en borrador.');
  var validas = categorias_();
  var cats = Array.isArray(datos.categorias) && datos.categorias.length ? datos.categorias : validas;
  cats.forEach(function (c) { if (validas.indexOf(c) < 0) throw errorApp_('DATOS', 'Categoría no válida.'); });

  var rc = contextoReglas_();
  var nuevas = [], sinCubrir = [];
  var ahora = new Date().toISOString();
  for (var f = p.desde; f <= p.hasta; f = sumarDias_(f, 1)) {
    cats.forEach(function (cat) {
      var tipo = tipoParaFecha_(rc, f, cat);
      if (!tipo) { sinCubrir.push(f + ' ' + cat + ' (sin tipo de guardia)'); return; }
      var hor = horario_(f, tipo);
      // ¿Ya hay alguien de plantilla de esa categoría en ese turno?
      var cubierto = Object.keys(rc.porUsuario).some(function (uid) {
        var u = rc.usuarios[uid];
        return u && u.categoria === cat && tipoPersonal_(u) !== 'residente' &&
          rc.porUsuario[uid].some(function (g) { return g.inicio < hor.fin && hor.inicio < g.fin; });
      });
      if (cubierto) return;
      var g = { fecha: f, tipoId: tipo.id, inicio: hor.inicio, fin: hor.fin };
      var mejor = candidatosPara_(rc, g, cat, []).filter(function (c) { return !c.avisos.length; })[0];
      if (!mejor) { sinCubrir.push(f + ' ' + cat); return; }
      var nueva = { id: Utilities.getUuid(), userId: mejor.id, fecha: f, tipoId: tipo.id, inicio: hor.inicio, fin: hor.fin,
        notas: '', creadoPor: ctx.usuario.id, creado: ahora, actualizado: ahora, excepcion: '' };
      nuevas.push(nueva);
      (rc.porUsuario[mejor.id] = rc.porUsuario[mejor.id] || []).push(nueva);
    });
  }
  tabla_('Guardias').insertarVarios(nuevas);
  auditar_(ctx.usuario.id, 'periodo_autocompletado', { id: p.id, creadas: nuevas.length, sinCubrir: sinCubrir.length });
  return { creadas: nuevas.length, sinCubrir: sinCubrir.slice(0, 100), totalSinCubrir: sinCubrir.length };
}

// ===================== candidatos (equidad, Cap. III y VIII) =====================

/** Personas de plantilla de la categoría que pueden hacer la guardia g, ordenadas por menos horas en el año. */
function candidatosPara_(rc, g, categoria, ignorar) {
  var anio = g.inicio.substring(0, 4);
  return Object.keys(rc.usuarios).map(function (id) { return rc.usuarios[id]; }).filter(function (u) {
    var tp = tipoPersonal_(u);
    return u.activo === '1' && u.categoria === categoria && tp !== 'residente' && tp !== 'ninguno';
  }).map(function (u) {
    var ev = evaluarAsignacion_(rc, u.id, g, { ignorar: ignorar });
    var horas = sumaHoras_(rc.porUsuario[u.id] || [], function (x) { return x.inicio.substring(0, 4) === anio && ignorar.indexOf(x.id) < 0; });
    return { id: u.id, nombre: nombreCompleto_(u), centro: u.centro, tipoPersonal: tipoPersonal_(u), horasAnio: redondear_(horas),
      limite: limiteAnual_(rc, u, anio), errores: ev.errores, avisos: ev.avisos };
  }).filter(function (c) { return !c.errores.length; })
    .sort(function (a, b) {
      var ra = a.limite ? a.horasAnio / a.limite : 1, rb = b.limite ? b.horasAnio / b.limite : 1;
      return ra - rb || a.horasAnio - b.horasAnio || a.nombre.localeCompare(b.nombre, 'es');
    });
}

function accionGuardiasCandidatos_(ctx, datos) {
  var g = tabla_('Guardias').buscar('id', id_(datos.id));
  if (!g) throw errorApp_('NO_ENCONTRADO', 'Guardia no encontrada.');
  var rc = contextoReglas_();
  var titular = rc.usuarios[g.userId];
  var categoria = titular ? titular.categoria : '';
  return candidatosPara_(rc, g, categoria, [g.id]).filter(function (c) { return c.id !== g.userId; }).map(function (c) {
    return { id: c.id, nombre: c.nombre, centro: c.centro, tipoPersonal: c.tipoPersonal, horasAnio: c.horasAnio, limite: c.limite, avisos: c.avisos };
  });
}

// ===================== incidencias (Cap. VI) =====================

function incidenciaParaCliente_(i, idx, guardias) {
  var g = guardias[i.guardiaId];
  var t = g ? idx.tipos[g.tipoId] : null;
  var p = function (id) { var u = idx.usuarios[id]; return u ? { id: u.id, nombre: nombreCompleto_(u), categoria: u.categoria } : null; };
  return {
    id: i.id, causa: i.causa, causaTexto: APP.CAUSAS_INCIDENCIA[i.causa] || i.causa, detalle: i.detalle, estado: i.estado,
    creado: i.creado, resueltoEn: i.resueltoEn, comentario: i.comentario,
    titular: p(i.titularId), sustituto: i.sustitutoId ? p(i.sustitutoId) : null,
    guardia: g ? { id: g.id, fecha: g.fecha, inicio: g.inicio, fin: g.fin, tipo: t ? t.nombre : '', color: t ? t.color : '#94a3b8' } : null
  };
}

function accionIncidenciasListar_(ctx) {
  var yo = ctx.usuario;
  var idx = indices_();
  var guardias = mapaGuardias_();
  return tabla_('Incidencias').filtrar(function (i) { return esAdmin_(yo) || i.titularId === yo.id; })
    .sort(function (a, b) { return a.creado < b.creado ? 1 : -1; }).slice(0, 300)
    .map(function (i) { return incidenciaParaCliente_(i, idx, guardias); });
}

function accionIncidenciasCrear_(ctx, datos) {
  var yo = ctx.usuario;
  var g = tabla_('Guardias').buscar('id', id_(datos.guardiaId, 'guardia'));
  if (!g || g.userId !== yo.id) throw errorApp_('PERMISO', 'Solo puedes comunicar incidencias de tus propias guardias.');
  if (g.fin <= ahoraLocal_()) throw errorApp_('DATOS', 'La guardia ya ha terminado.');
  var causa = datos.causa;
  if (!claveDe_(APP.CAUSAS_INCIDENCIA, causa)) throw errorApp_('DATOS', 'Causa no válida.');
  var detalle = texto_(datos.detalle, 'observaciones', 300, false);
  var t = tabla_('Incidencias');
  if (t.filtrar(function (i) { return i.guardiaId === g.id && i.estado === 'abierta'; }).length) {
    throw errorApp_('DUPLICADO', 'Ya hay una incidencia abierta para esta guardia.');
  }
  var inc = { id: Utilities.getUuid(), guardiaId: g.id, titularId: yo.id, causa: causa, detalle: detalle, estado: 'abierta',
    creado: new Date().toISOString(), resueltoPor: '', resueltoEn: '', sustitutoId: '', comentario: '' };
  t.insertar(inc);
  anularCambiosDeGuardia_(g.id, yo.id);
  auditar_(yo.id, 'incidencia_comunicada', { id: inc.id, guardiaId: g.id, causa: causa });
  var admins = tabla_('Usuarios').filtrar(function (u) { return u.activo === '1' && esAdmin_(u); });
  admins.forEach(function (a) {
    enviarCorreo_(a.email, 'Incidencia en una guardia: hay que buscar cobertura',
      '<p><b>' + escHtml_(nombreCompleto_(yo)) + '</b> (' + escHtml_(yo.categoria) + ') no podrá hacer su guardia del <b>' +
      escHtml_(formatoLegible_(g.inicio)) + '</b>.</p><p>Causa: ' + escHtml_(APP.CAUSAS_INCIDENCIA[causa]) + '.</p>' +
      botonCorreo_(urlWeb_('#/cambios'), 'Buscar sustituto'));
  });
  return incidenciaParaCliente_(inc, indices_(), mapaGuardias_());
}

function accionIncidenciasResolver_(ctx, datos) {
  var t = tabla_('Incidencias');
  var inc = t.buscar('id', id_(datos.id));
  if (!inc) throw errorApp_('NO_ENCONTRADO', 'Incidencia no encontrada.');
  if (inc.estado !== 'abierta') throw errorApp_('ESTADO', 'La incidencia ya está resuelta.');
  var comentario = texto_(datos.comentario, 'comentario', 300, false);
  var tg = tabla_('Guardias');
  var g = tg.buscar('id', inc.guardiaId);
  var sustituto = null;
  if (datos.anular === true) {
    inc.estado = 'anulada';
  } else {
    if (!g) throw errorApp_('NO_ENCONTRADO', 'La guardia ya no existe.');
    var rc = contextoReglas_();
    sustituto = rc.usuarios[id_(datos.sustitutoId, 'sustituto')];
    if (!sustituto || sustituto.id === g.userId) throw errorApp_('DATOS', 'Sustituto no válido.');
    var titular = rc.usuarios[g.userId];
    if (titular && sustituto.categoria !== titular.categoria) throw errorApp_('DATOS', 'El sustituto debe ser de la misma categoría.');
    if (tipoPersonal_(sustituto) === 'residente') throw errorApp_('REGLAS', 'Un residente no puede cubrir una guardia como personal estructural.');
    var excepcion = exigirReglas_(evaluarAsignacion_(rc, sustituto.id, g, { ignorar: [g.id] }), datos, true);
    g.userId = sustituto.id;
    g.actualizado = new Date().toISOString();
    if (excepcion) g.excepcion = excepcion;
    tg.actualizar(g);
    anularCambiosDeGuardia_(g.id, ctx.usuario.id);
    inc.estado = 'cubierta';
    inc.sustitutoId = sustituto.id;
  }
  inc.resueltoPor = ctx.usuario.id;
  inc.resueltoEn = new Date().toISOString();
  inc.comentario = comentario;
  t.actualizar(inc);
  auditar_(ctx.usuario.id, 'incidencia_resuelta', { id: inc.id, estado: inc.estado, sustitutoId: inc.sustitutoId });
  if (sustituto && g) {
    enviarCorreo_(sustituto.email, 'Se te ha asignado una guardia',
      '<p>Se te ha asignado la guardia del <b>' + escHtml_(formatoLegible_(g.inicio)) + '</b> para cubrir una incidencia.</p>' +
      botonCorreo_(urlWeb_('#/calendario'), 'Ver mis guardias'));
  }
  return incidenciaParaCliente_(inc, indices_(), mapaGuardias_());
}

/** Cierra las incidencias abiertas de unas guardias ({id: true}) que se han reasignado o eliminado por otra vía. */
function cerrarIncidencias_(ids, actorId, estado, comentario, sustitutoId) {
  var t = tabla_('Incidencias');
  t.filtrar(function (i) { return i.estado === 'abierta' && ids[i.guardiaId]; }).forEach(function (i) {
    i.estado = estado;
    i.comentario = comentario;
    i.sustitutoId = sustitutoId || '';
    i.resueltoPor = actorId;
    i.resueltoEn = new Date().toISOString();
    t.actualizar(i);
    auditar_(actorId, 'incidencia_resuelta', { id: i.id, estado: estado, sustitutoId: i.sustitutoId });
  });
}

// ===================== cómputo horario y libranzas (Cap. III y IV) =====================

function computoPersona_(rc, u, anio) {
  var R = rc.reglas;
  var tp = tipoPersonal_(u);
  var gs = (rc.porUsuario[u.id] || []).filter(function (g) { return g.inicio.substring(0, 4) === anio; });
  var trimestres = [1, 2, 3, 4].map(function (q) {
    var lista = gs.filter(function (g) { return trimestre_(g.fecha) === q; });
    return { guardias: lista.length, horas: redondear_(sumaHoras_(lista, function () { return true; })),
      conLibranza: Math.min(lista.length, R.guardiasTrimestreLibranza) };
  });
  var meses = [];
  for (var m = 1; m <= 12; m++) {
    var mm = anio + '-' + (m < 10 ? '0' : '') + m;
    meses.push(redondear_(sumaHoras_(gs, function (g) { return g.inicio.substring(0, 7) === mm; })));
  }
  var domFest = gs.filter(function (g) { return esDomingoOFestivo_(rc, g.fecha); }).length;
  var horas = redondear_(sumaHoras_(gs, function () { return true; }));
  var limite = limiteAnual_(rc, u, anio);
  var avisos = [];
  if (limite !== null && horas > limite) avisos.push('Supera el máximo anual.');
  if (tp === 'ac') {
    var hoyMes = ahoraLocal_().substring(0, 7);
    meses.forEach(function (h, i) {
      var mm = anio + '-' + (i < 9 ? '0' : '') + (i + 1);
      if (mm < hoyMes && h > 0 && h < R.acMinMes) avisos.push('Mes ' + (i + 1) + ': ' + h + ' h, por debajo de las ' + R.acMinMes + ' h necesarias para la carrera profesional.');
    });
  }
  var l = rc.limites[u.id + '|' + anio];
  return {
    id: u.id, nombre: nombreCompleto_(u), categoria: u.categoria, centro: u.centro, tipoPersonal: tp,
    guardias: gs.length, horas: horas, limite: limite, ampliacion: !!(l && Number(l.horasMax) > R.limiteEap), exento: exento_(rc, u.id, anio),
    trimestres: trimestres, meses: meses, domingosFestivos: domFest, festivosConLibranza: Math.min(domFest, R.festivosLibranzaAnual),
    avisos: avisos
  };
}

function accionComputo_(ctx, datos) {
  var anio = String(Number(datos.anio || ahoraLocal_().substring(0, 4)));
  if (!/^\d{4}$/.test(anio)) throw errorApp_('DATOS', 'Año no válido.');
  var rc = contextoReglas_();
  var yo = ctx.usuario;
  var lista = esAdmin_(yo)
    ? Object.keys(rc.usuarios).map(function (id) { return rc.usuarios[id]; }).filter(function (u) {
      return (u.activo === '1' && tipoPersonal_(u) !== 'ninguno') || (rc.porUsuario[u.id] || []).length;
    })
    : [yo];
  return {
    anio: anio,
    reglas: { guardiasTrimestreLibranza: rc.reglas.guardiasTrimestreLibranza, festivosLibranzaAnual: rc.reglas.festivosLibranzaAnual,
      acMinMes: rc.reglas.acMinMes, acMaxMes: rc.reglas.acMaxMes },
    personas: lista.map(function (u) { return computoPersona_(rc, u, anio); })
      .sort(function (a, b) { return a.categoria.localeCompare(b.categoria, 'es') || a.nombre.localeCompare(b.nombre, 'es'); })
  };
}
