'use strict';
/** Instrucción 1-2027 (Atención Continuada, Dpto. de Salud de Elda): cada regla, de extremo a extremo por la API. */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError, HORA, tokenDeCorreo } = require('./_helpers');

const SA = 'sa@demo.es', ADM = 'admin@demo.es';
const M1 = 'medico1@demo.es', M2 = 'medico2@demo.es', M3 = 'medico3@demo.es', M4 = 'medico4@demo.es', M5 = 'medico5@demo.es';
const MIR = 'mir1@demo.es', ENF1 = 'enfermera1@demo.es', ENF2 = 'enfermero2@demo.es';
const N = 'Centro de Salud Norte', S = 'Centro de Salud Sur';
const ID0 = '00000000-0000-4000-8000-000000000000';

// ---------- utilidades ----------

/** Suma días a 'YYYY-MM-DD'. */
function dia(fecha, n) {
  return new Date(Date.parse(fecha + 'T00:00:00Z') + n * 86400000).toISOString().substring(0, 10);
}

function dow(fecha) {
  return new Date(fecha + 'T00:00:00Z').getUTCDay();
}

function horasEntre(a, b) {
  return (Date.parse(b + ':00Z') - Date.parse(a + ':00Z')) / 3600000;
}

/** Crea una guardia como administrador (devuelve la respuesta cruda). El tipo se elige según la fecha salvo que se indique. */
function crearG(env, email, fecha, extra, tipo) {
  const t = tipo ? env.tipo(tipo) : env.tipoPara(fecha);
  return env.as(ADM, 'guardias.crear', Object.assign({ userId: env.id(email), fecha, tipoId: t.id }, extra || {}));
}

function okG(env, email, fecha, extra, tipo) {
  const r = crearG(env, email, fecha, extra, tipo);
  assert.equal(r.ok, true, `crear guardia ${email} ${fecha}: ${JSON.stringify(r)}`);
  return r.datos;
}

/** Inserta guardias directamente en la hoja, sin pasar por las reglas (preparación de datos). */
function sembrar(env, email, fechas) {
  env.contexto.reiniciarCachePeticion_();
  const t = env.contexto.tabla_('Guardias');
  const ahora = new Date(env.reloj.t).toISOString();
  for (const fecha of fechas) {
    const tipo = env.tipoPara(fecha);
    const inicio = fecha + 'T' + tipo.horaInicio;
    const fin = new Date(Date.parse(inicio + ':00Z') + tipo.duracionHoras * 3600000).toISOString().substring(0, 16);
    t.insertar({ id: env.contexto.Utilities.getUuid(), userId: env.id(email), fecha, tipoId: tipo.id, inicio, fin, notas: '',
      creadoPor: env.id(SA), creado: ahora, actualizado: ahora, excepcion: '' });
  }
  env.contexto.reiniciarCachePeticion_();
}

/** Alta de una persona nueva (queda registrada en env.usuarios para usar env.id). */
function persona(env, email, extra) {
  const u = env.ok(SA, 'usuarios.crear', Object.assign({ email, nombre: email.split('@')[0], apellidos: 'Prueba', categoria: 'Medicina',
    centro: N, tipoPersonal: 'eap' }, extra || {}));
  env.usuarios[email] = u;
  return u;
}

/** Actualiza una persona conservando los datos que no se indican (usuarios.actualizar exige nombre y categoría). */
function actualizar(env, email, extra) {
  const u = env.filas('Usuarios').find((x) => x.email === email);
  const datos = Object.assign({ id: u.id, email: u.email, colegiado: u.colegiado, nombre: u.nombre, apellidos: u.apellidos,
    categoria: u.categoria, rol: u.rol, activo: u.activo === '1' }, extra || {});
  return env.as(ADM, 'usuarios.actualizar', datos);
}

/** Activa la cuenta de una persona nueva y abre sesión (para que pueda usar acciones de usuario). */
function conSesion(env, email) {
  const correo = [...env.correos].reverse().find((m) => m.to === email);
  const a = env.llamar('auth.restablecer', { token: tokenDeCorreo(correo), password: env.pw });
  assert.equal(a.ok, true, JSON.stringify(a));
  env.tokens[email] = env.loginOk(email);
}

/** Lunes a viernes 'laborables' y sábados/domingos para fechas de junio-julio de 2026 (lunes 1 de junio). */
const semana = { lun: '2026-06-08', mar: '2026-06-09', mie: '2026-06-10', jue: '2026-06-11', vie: '2026-06-12', sab: '2026-06-13', dom: '2026-06-14' };

// ===================== Cap. II: horarios y tipo de día =====================

describe('Cap. II: tipos de guardia y calendario de festivos', () => {
  const env = crear();

  test('los tipos por defecto son 15:00-08:00 (17 h, laborable) y 08:00-08:00 (24 h, festivo)', () => {
    const tipos = env.ok(M1, 'config.datos', {}).tipos;
    assert.deepEqual(tipos.map((t) => t.nombre).sort(), ['Festivo 24 h', 'Laborable 17 h']);
    const lab = tipos.find((t) => t.nombre === 'Laborable 17 h'), fes = tipos.find((t) => t.nombre === 'Festivo 24 h');
    assert.deepEqual([lab.horaInicio, lab.duracionHoras, lab.dias], ['15:00', 17, 'laborable']);
    assert.deepEqual([fes.horaInicio, fes.duracionHoras, fes.dias], ['08:00', 24, 'festivo']);
  });

  test('guardia laborable: 15:00 hasta las 08:00 del día siguiente (17 h)', () => {
    const g = okG(env, M1, semana.mie);
    assert.equal(g.inicio, '2026-06-10T15:00');
    assert.equal(g.fin, '2026-06-11T08:00');
    assert.equal(g.horas, 17);
    assert.equal(g.tipo, 'Laborable 17 h');
  });

  test('guardia de festivo: 08:00 hasta las 08:00 del día siguiente (24 h)', () => {
    const g = okG(env, M2, semana.sab);
    assert.equal(g.inicio, '2026-06-13T08:00');
    assert.equal(g.fin, '2026-06-14T08:00');
    assert.equal(g.horas, 24);
  });

  test('el tipo laborable se rechaza en sábado, domingo y festivo', () => {
    for (const f of [semana.sab, semana.dom, '2026-10-12', '2026-12-08']) {
      const r = esError(crearG(env, M3, f, {}, 'Laborable 17 h'), 'REGLAS');
      assert.match(r.error.mensaje, /sábado, domingo o festivo/);
    }
    assert.equal(env.filas('Guardias').filter((g) => g.userId === env.id(M3)).length, 0);
  });

  test('el tipo festivo se rechaza en día laborable, y se acepta en un festivo entre semana', () => {
    for (const f of [semana.lun, semana.mie, '2026-06-19']) {
      const r = esError(crearG(env, M3, f, {}, 'Festivo 24 h'), 'REGLAS');
      assert.match(r.error.mensaje, /laborable/);
    }
    assert.ok(env.filas('Festivos').some((f) => f.fecha === '2026-10-12' && dow('2026-10-12') === 1), 'el 12-oct-2026 es lunes y festivo');
    assert.equal(crearG(env, M3, '2026-10-12', {}, 'Festivo 24 h').ok, true);
    assert.equal(crearG(env, M3, '2026-12-08', {}, 'Festivo 24 h').ok, true);
  });

  test('el tipo de día lo decide la fecha de inicio de la guardia', () => {
    // viernes laborable termina el sábado; el domingo 24 h empieza exactamente 24 h después
    assert.equal(crearG(env, M4, '2026-06-19', {}, 'Laborable 17 h').ok, true);
    assert.equal(crearG(env, M4, '2026-06-21', {}, 'Festivo 24 h').ok, true);
  });

  test('guardias.actualizar también aplica el tipo de día', () => {
    const g = okG(env, M4, '2026-07-01');
    esError(env.as(ADM, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: '2026-07-04', tipoId: g.tipoId }), 'REGLAS'); // sábado
    assert.equal(env.as(ADM, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: '2026-07-02', tipoId: g.tipoId }).ok, true);
  });

  test('un tipo propio con dias=todos vale cualquier día; tipos.guardar valida «dias»', () => {
    const t = env.ok(SA, 'tipos.guardar', { nombre: 'Tarde libre', horaInicio: '16:00', duracionHoras: 8 });
    assert.equal(t.dias, 'todos');
    const lab = env.ok(SA, 'tipos.guardar', { nombre: 'Solo laborables', horaInicio: '16:00', duracionHoras: 8, dias: 'laborable' });
    assert.equal(lab.dias, 'laborable');
    assert.equal(env.ok(SA, 'tipos.guardar', { nombre: 'Rara', horaInicio: '16:00', duracionHoras: 8, dias: 'quizá' }).dias, 'todos');
    assert.equal(env.as(ADM, 'guardias.crear', { userId: env.id(ENF1), fecha: semana.sab, tipoId: t.id }).ok, true);
    esError(env.as(ADM, 'guardias.crear', { userId: env.id(ENF1), fecha: '2026-07-18', tipoId: lab.id }), 'REGLAS');
  });
});

describe('festivos: gestión por administración', () => {
  const env = crear();
  const lista = () => env.ok(M1, 'config.datos', {}).festivos;

  test('la instalación precarga los festivos nacionales del año y del siguiente', () => {
    const f = lista().map((x) => x.fecha);
    for (const x of ['2026-01-01', '2026-10-12', '2026-12-08', '2026-12-25', '2027-01-06', '2027-03-26']) assert.ok(f.includes(x), x);
    assert.ok(f.includes('2026-04-03'), 'Viernes Santo de 2026');
  });

  test('guardar, renombrar sin duplicar y eliminar', () => {
    const r = env.ok(ADM, 'festivos.guardar', { fecha: '2026-09-09', nombre: 'Fiesta local' });
    assert.deepEqual(r, { fecha: '2026-09-09', nombre: 'Fiesta local' });
    env.ok(ADM, 'festivos.guardar', { fecha: '2026-09-09', nombre: 'Fiesta renombrada' });
    const f = lista().filter((x) => x.fecha === '2026-09-09');
    assert.deepEqual(f, [{ fecha: '2026-09-09', nombre: 'Fiesta renombrada' }]);
    env.ok(ADM, 'festivos.eliminar', { fecha: '2026-09-09' });
    assert.equal(lista().filter((x) => x.fecha === '2026-09-09').length, 0);
    esError(env.as(ADM, 'festivos.eliminar', { fecha: '2026-09-09' }), 'NO_ENCONTRADO');
  });

  test('validación de fecha y nombre', () => {
    for (const fecha of ['2026-02-30', 'x', '', undefined, 20260909]) esError(env.as(ADM, 'festivos.guardar', { fecha, nombre: 'a' }), 'DATOS');
    esError(env.as(ADM, 'festivos.guardar', { fecha: '2026-09-09', nombre: '' }), 'DATOS');
    esError(env.as(ADM, 'festivos.guardar', { fecha: '2026-09-09', nombre: 'a'.repeat(81) }), 'DATOS');
    esError(env.as(ADM, 'festivos.eliminar', { fecha: 'x' }), 'DATOS');
  });

  test('añadir un festivo entre semana cambia el tipo de guardia válido ese día, y quitarlo lo revierte', () => {
    const e = crear();
    esError(crearG(e, M1, '2026-09-09', {}, 'Festivo 24 h'), 'REGLAS');
    e.ok(ADM, 'festivos.guardar', { fecha: '2026-09-09', nombre: 'Local' });
    esError(crearG(e, M1, '2026-09-09', {}, 'Laborable 17 h'), 'REGLAS');
    assert.equal(crearG(e, M1, '2026-09-09', {}, 'Festivo 24 h').ok, true);
    e.ok(ADM, 'festivos.eliminar', { fecha: '2026-09-09' });
    esError(crearG(e, M2, '2026-09-09', {}, 'Festivo 24 h'), 'REGLAS');
    assert.equal(crearG(e, M2, '2026-09-09', {}, 'Laborable 17 h').ok, true);
  });

  test('festivos.nacionales añade los nacionales del año, con Viernes Santo correcto, sin duplicar', () => {
    const antes = lista().length;
    // 2027 ya está precargado: no añade nada
    assert.equal(env.ok(ADM, 'festivos.nacionales', { anio: 2027 }).anadidos, 0);
    assert.equal(lista().length, antes);
    assert.equal(lista().filter((x) => x.fecha === '2027-03-26').length, 1);
    assert.equal(lista().find((x) => x.fecha === '2027-03-26').nombre, 'Viernes Santo');
    // 2028: 9 fijos + Viernes Santo (Pascua 16-abr-2028)
    assert.equal(env.ok(ADM, 'festivos.nacionales', { anio: 2028 }).anadidos, 10);
    assert.equal(lista().filter((x) => x.fecha === '2028-04-14').length, 1);
    assert.equal(lista().find((x) => x.fecha === '2028-04-14').nombre, 'Viernes Santo');
    assert.equal(env.ok(ADM, 'festivos.nacionales', { anio: 2028 }).anadidos, 0);
    assert.equal(lista().length, antes + 10);
    // 2029: Pascua 1-abr-2029 -> Viernes Santo 30-mar
    env.ok(ADM, 'festivos.nacionales', { anio: 2029 });
    assert.ok(lista().some((x) => x.fecha === '2029-03-30' && x.nombre === 'Viernes Santo'));
  });

  test('festivos.nacionales respeta un festivo ya personalizado y valida el año', () => {
    env.ok(ADM, 'festivos.guardar', { fecha: '2030-01-01', nombre: 'Año Nuevo (editado)' });
    assert.equal(env.ok(ADM, 'festivos.nacionales', { anio: 2030 }).anadidos, 9);
    assert.equal(lista().find((x) => x.fecha === '2030-01-01').nombre, 'Año Nuevo (editado)');
    for (const anio of [2019, 2101, 'x', undefined, null]) esError(env.as(ADM, 'festivos.nacionales', { anio }), 'DATOS');
  });

  test('un usuario no puede modificar festivos', () => {
    esError(env.as(M1, 'festivos.guardar', { fecha: '2026-09-10', nombre: 'x' }), 'PERMISO');
    esError(env.as(M1, 'festivos.eliminar', { fecha: '2026-10-12' }), 'PERMISO');
    esError(env.as(M1, 'festivos.nacionales', { anio: 2031 }), 'PERMISO');
    assert.ok(lista().some((x) => x.fecha === '2026-10-12'));
  });
});

// ===================== Cap. III: límites de horas =====================

describe('Cap. III: límite anual del personal de EAP (425 h) y ampliación (hasta 850 h)', () => {
  const env = crear();
  const sabados = Array.from({ length: 17 }, (_, i) => dia('2026-06-06', 7 * i)); // 17 x 24 h = 408 h

  test('425 h/año: se permite llegar al máximo exacto y se bloquea lo que lo supere', () => {
    sembrar(env, M2, sabados);
    const ok = crearG(env, M2, '2026-09-28'); // lunes laborable: 408 + 17 = 425
    assert.equal(ok.ok, true, JSON.stringify(ok));
    const r = esError(crearG(env, M2, '2026-09-30'), 'REGLAS'); // 442 h
    assert.match(r.error.mensaje, /máximo anual de 425 h/);
    esError(crearG(env, M2, '2026-10-03', {}, 'Festivo 24 h'), 'REGLAS');
    assert.equal(env.filas('Guardias').filter((g) => g.userId === env.id(M2)).length, 18); // 17 sembradas + la del 28-sep
  });

  test('las horas se cuentan por el año de inicio de la guardia', () => {
    // el 31-dic termina el 1-ene pero cuenta en 2026 (lleno); el 2-ene-2027 cuenta en 2027
    esError(crearG(env, M2, '2026-12-31'), 'REGLAS');
    assert.equal(crearG(env, M2, '2027-01-02').ok, true);
    assert.equal(crearG(env, M2, '2027-01-05').ok, true);
  });

  test('config.datos publica los límites vigentes', () => {
    const r = env.ok(M1, 'config.datos', {}).reglas;
    assert.deepEqual([r.limiteEap, r.limiteEapAmpliado, r.limiteAcAnual, r.acMinMes, r.acMaxMes, r.descansoHoras],
      [425, 850, 2297, 136, 210, 24]);
    assert.equal(r.permitirCesiones, false);
    assert.equal(r.permutaMismaDuracion, true);
  });

  test('limites.guardar: la ampliación voluntaria (425-850 h) sube el límite de ese año', () => {
    const r = env.ok(ADM, 'limites.guardar', { userId: env.id(M2), anio: 2026, horasMax: 600, nota: 'Solicitada en noviembre' });
    assert.deepEqual(r, { userId: env.id(M2), anio: '2026', horasMax: 600, exento: false, nota: 'Solicitada en noviembre' });
    assert.equal(crearG(env, M2, '2026-09-30').ok, true); // 442 h <= 600
    assert.equal(crearG(env, M2, '2026-12-31').ok, true);
    // pero el año siguiente conserva el máximo normal
    const e = env.ok(ADM, 'limites.listar', { anio: 2026 }).find((x) => x.userId === env.id(M2));
    assert.deepEqual([e.horasMax, e.exento, e.nota], [600, false, 'Solicitada en noviembre']);
    assert.equal(env.ok(ADM, 'limites.listar', { anio: 2027 }).find((x) => x.userId === env.id(M2)), undefined);
  });

  test('con ampliación, el tope pasa a ser el concedido y nunca más de 850', () => {
    const e = crear();
    sembrar(e, M2, Array.from({ length: 24 }, (_, i) => dia('2026-06-06', 7 * i))); // 576 h
    e.ok(ADM, 'limites.guardar', { userId: e.id(M2), anio: '2026', horasMax: 600 });
    assert.equal(crearG(e, M2, '2026-11-23').ok, true); // laborable: 593 h
    const r = esError(crearG(e, M2, '2026-11-25'), 'REGLAS'); // 610 h > 600
    assert.match(r.error.mensaje, /máximo anual de 600 h/);
    e.ok(ADM, 'limites.guardar', { userId: e.id(M2), anio: '2026', horasMax: 850 });
    assert.equal(crearG(e, M2, '2026-11-25').ok, true);
    // una ampliación inferior al máximo normal no baja el límite
    const e2 = crear();
    e2.config('LIMITE_EAP', 100);
    e2.ok(ADM, 'limites.guardar', { userId: e2.id(M2), anio: '2026', horasMax: 100 });
  });

  test('limites.guardar: validación', () => {
    for (const horasMax of [424, 851, 1000, 'abc', {}]) {
      esError(env.as(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2026', horasMax }), 'DATOS');
    }
    esError(env.as(ADM, 'limites.guardar', { userId: env.id(M3), anio: '2026', horasMax: 500 }), 'DATOS'); // AC: no se amplía
    esError(env.as(ADM, 'limites.guardar', { userId: env.id(MIR), anio: '2026', horasMax: 500 }), 'DATOS');
    esError(env.as(ADM, 'limites.guardar', { userId: env.id(M2), anio: 'x', horasMax: 500 }), 'DATOS');
    esError(env.as(ADM, 'limites.guardar', { userId: env.id(M2), anio: 99, horasMax: 500 }), 'DATOS');
    esError(env.as(ADM, 'limites.guardar', { userId: ID0, anio: '2026', horasMax: 500 }), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'limites.guardar', { userId: 'x', anio: '2026' }), 'DATOS');
    esError(env.as(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2026', exento: 'si' }), 'DATOS');
    esError(env.as(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2026', nota: 'a'.repeat(201) }), 'DATOS');
    assert.equal(env.as(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2027', horasMax: 425 }).ok, true);
    assert.equal(env.as(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2027', horasMax: 850 }).ok, true);
  });

  test('limites.guardar sin datos elimina la fila; limites.listar valida el año; solo administración', () => {
    env.ok(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2027' });
    assert.equal(env.ok(ADM, 'limites.listar', { anio: '2027' }).find((x) => x.userId === env.id(M2)), undefined);
    esError(env.as(ADM, 'limites.listar', { anio: 'x' }), 'DATOS');
    esError(env.as(M2, 'limites.listar', { anio: 2026 }), 'PERMISO');
    esError(env.as(M2, 'limites.guardar', { userId: env.id(M2), anio: '2026', horasMax: 850 }), 'PERMISO');
  });
});

describe('Cap. III: contratos de Atención Continuada (2.297 h/año y 136-210 h/mes)', () => {
  test('máximo 210 h al mes: se bloquea la guardia que lo superaría, y otro mes no se ve afectado', () => {
    const env = crear();
    // 13 laborables de junio separados por el descanso (lun, mié, vie): 12 x 17 = 204 h
    const fechas = ['2026-06-01', '2026-06-03', '2026-06-05', '2026-06-08', '2026-06-10', '2026-06-12', '2026-06-15', '2026-06-17',
      '2026-06-19', '2026-06-22', '2026-06-24', '2026-06-26', '2026-06-29'];
    fechas.slice(0, 12).forEach((f) => okG(env, M4, f));
    const r = esError(crearG(env, M4, fechas[12]), 'REGLAS'); // 221 h
    assert.match(r.error.mensaje, /máximo mensual de 210 h/);
    assert.equal(crearG(env, M4, '2026-07-01').ok, true);
    // el personal de EAP no tiene límite mensual
    fechas.forEach((f) => assert.equal(crearG(env, M2, f).ok, true, f));
  });

  test('máximo mensual con guardias de 24 h: 8 x 24 + 17 = 209 h cabe, otra no', () => {
    const env = crear();
    const sab = ['2026-08-01', '2026-08-02', '2026-08-08', '2026-08-09', '2026-08-15', '2026-08-16', '2026-08-22', '2026-08-23'];
    sembrar(env, M3, sab); // 192 h (incumplen el descanso; es preparación de datos)
    assert.equal(crearG(env, M3, '2026-08-26').ok, true); // 209 h
    esError(crearG(env, M3, '2026-08-28'), 'REGLAS'); // 226 h
  });

  test('máximo anual de 2.297 h (por año de inicio) con el mes por debajo de 210 h', () => {
    const env = crear();
    // 11 meses (ene-nov) x 8 festivos x 24 h = 2.112 h; diciembre: 7 festivos (168 h)
    const finde = (anio, mes) => {
      const r = [];
      for (let d = dia(`${anio}-${mes}-01`, 0); d.substring(5, 7) === mes; d = dia(d, 1)) if (dow(d) === 0 || dow(d) === 6) r.push(d);
      return r;
    };
    for (let m = 1; m <= 11; m++) sembrar(env, M3, finde(2026, String(m).padStart(2, '0')).slice(0, 8));
    sembrar(env, M3, ['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13', '2026-12-19', '2026-12-20', '2026-12-26']);
    assert.equal(crearG(env, M3, '2026-12-28').ok, true); // 2.112 + 168 + 17 = 2.297 h exactos
    const r = esError(crearG(env, M3, '2026-12-31'), 'REGLAS'); // 2.314 h; diciembre 202 h (<210)
    assert.match(r.error.mensaje, /máximo anual de 2297 h/);
    assert.ok(!/mensual/.test(r.error.mensaje));
    assert.equal(crearG(env, M3, '2027-01-02').ok, true, 'cuenta en 2027');
    assert.equal(env.ok(SA, 'computo.resumen', { anio: 2026 }).personas.find((p) => p.id === env.id(M3)).limite, 2297);
  });

  test('un administrador no puede ampliar horas a un contrato de AC; los límites son configurables', () => {
    const env = crear();
    esError(env.as(ADM, 'limites.guardar', { userId: env.id(M4), anio: 2026, horasMax: 500 }), 'DATOS');
    env.config('AC_MAX_MES', 30);
    okG(env, M4, '2026-06-03');
    esError(crearG(env, M4, '2026-06-05'), 'REGLAS'); // 34 h > 30 h
  });
});

// ===================== Cap. IV =====================

describe('Cap. IV.1: descanso obligatorio entre guardias', () => {
  test('una guardia que empieza el mismo día a las 15:00 de otra que termina a las 08:00 se rechaza', () => {
    const env = crear();
    okG(env, M1, semana.mie); // termina el jueves 08:00
    const r = esError(crearG(env, M1, semana.jue), 'REGLAS'); // empezaría 7 h después
    assert.match(r.error.mensaje, /descanso obligatorio de 24 h/);
    assert.equal(crearG(env, M1, semana.vie).ok, true); // 31 h
  });

  test('el descanso se exige en ambos sentidos', () => {
    const env = crear();
    okG(env, M1, semana.vie);
    esError(crearG(env, M1, semana.jue), 'REGLAS'); // termina el viernes 08:00; la otra empieza 7 h después
    assert.equal(crearG(env, M1, semana.mar).ok, true);
  });

  test('con 24 h exactas de descanso es válido; con 23 h no', () => {
    const env = crear();
    okG(env, M1, semana.vie); // termina el sábado 08:00
    esError(crearG(env, M1, semana.sab), 'REGLAS'); // festivo desde el sábado 08:00: 0 h
    assert.equal(crearG(env, M1, semana.dom).ok, true); // domingo 08:00: 24 h exactas
    // termina el lunes 08:00; lunes laborable 15:00 -> 31 h... y 23 h con un tipo propio
    const t = env.ok(SA, 'tipos.guardar', { nombre: 'Madrugada', horaInicio: '07:00', duracionHoras: 2 });
    esError(env.as(ADM, 'guardias.crear', { userId: env.id(M1), fecha: '2026-06-16', tipoId: t.id }), 'REGLAS'); // 23 h tras el 15-jun 08:00
    assert.equal(env.as(ADM, 'guardias.crear', { userId: env.id(M1), fecha: '2026-06-17', tipoId: t.id }).ok, true);
  });

  test('el descanso es por persona: otra persona puede cubrir el turno siguiente', () => {
    const env = crear();
    okG(env, M2, semana.mie);
    assert.equal(crearG(env, M3, semana.jue).ok, true);
  });

  test('DESCANSO_HORAS es configurable', () => {
    const env = crear();
    env.config('DESCANSO_HORAS', 48);
    okG(env, M2, '2026-06-15'); // termina el martes 08:00
    esError(crearG(env, M2, '2026-06-17'), 'REGLAS'); // 31 h < 48 h
    assert.equal(crearG(env, M2, '2026-06-18').ok, true); // 55 h
    env.config('DESCANSO_HORAS', 0);
    okG(env, M3, semana.vie);
    assert.equal(crearG(env, M3, semana.sab).ok, true, 'sin descanso se permiten guardias contiguas');
    esError(crearG(env, M3, semana.sab), 'REGLAS'); // pero nunca solapadas
    env.config('DESCANSO_HORAS', 'abc'); // valor inválido: vuelve al de la Instrucción
    esError(crearG(env, M4, semana.jue) && crearG(env, M4, semana.mie) && crearG(env, M4, semana.jue), 'REGLAS');
  });

  test('la revisión del descanso también rige al cambiar la asignación (guardias.actualizar)', () => {
    const env = crear();
    okG(env, M1, semana.mie);
    const g = okG(env, M1, '2026-06-19');
    esError(env.as(ADM, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: semana.jue, tipoId: g.tipoId }), 'REGLAS');
    assert.equal(env.as(ADM, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: '2026-06-17', tipoId: g.tipoId }).ok, true);
  });
});

describe('Cap. IV.2: coincidencia de dos profesionales del mismo EAP y categoría', () => {
  function entorno() {
    const env = crear();
    persona(env, 'eap2@demo.es', { centro: N });
    return env;
  }

  test('dos de plantilla del mismo EAP y categoría en guardias solapadas exigen autorización', () => {
    const env = entorno();
    okG(env, M1, semana.mie); // medico1: Norte, Medicina
    const r = esError(crearG(env, 'eap2@demo.es', semana.mie), 'REQUIERE_AUTORIZACION');
    assert.match(r.error.mensaje, /mismo EAP/);
    assert.match(r.error.mensaje, /Jefe de Zona/);
    assert.equal(env.filas('Guardias').filter((g) => g.userId === env.id('eap2@demo.es')).length, 0);
  });

  test('la coincidencia es por solape de horario: también con guardias de distinto tipo parcialmente solapadas', () => {
    const env = entorno();
    okG(env, M1, semana.vie); // vie 15:00 -> sáb 08:00
    // sáb 08:00 no solapa (contigua)
    assert.equal(crearG(env, 'eap2@demo.es', semana.sab).ok, true);
    // un tipo propio que empieza a las 20:00 del viernes solapa
    const t = env.ok(SA, 'tipos.guardar', { nombre: 'Noche', horaInicio: '20:00', duracionHoras: 4 });
    esError(env.as(ADM, 'guardias.crear', { userId: env.id(M5), fecha: semana.vie, tipoId: t.id }), 'REGLAS'); // medico5 está exento en 2026
    persona(env, 'eap3@demo.es', { centro: N });
    esError(env.as(ADM, 'guardias.crear', { userId: env.id('eap3@demo.es'), fecha: semana.vie, tipoId: t.id }), 'REQUIERE_AUTORIZACION');
  });

  test('administración puede autorizar con motivo; queda guardado, listado y auditado', () => {
    const env = entorno();
    okG(env, M1, semana.mie);
    const g = okG(env, 'eap2@demo.es', semana.mie, { autorizarExcepcion: true, motivoExcepcion: ' Autorizado por el Jefe de Zona ' });
    assert.equal(g.excepcion, 'Autorizado por el Jefe de Zona');
    assert.equal(env.guardiaFila(g.id).excepcion, 'Autorizado por el Jefe de Zona');
    const listada = env.ok(ADM, 'guardias.listar', { desde: semana.mie, hasta: semana.mie }).find((x) => x.id === g.id);
    assert.equal(listada.excepcion, 'Autorizado por el Jefe de Zona');
    assert.ok(env.filas('Auditoria').some((a) => a.accion === 'guardia_creada' && /Jefe de Zona/.test(a.detalle)));
    // la guardia sin excepción tiene el campo vacío
    assert.equal(env.ok(ADM, 'guardias.listar', { desde: semana.mie, hasta: semana.mie }).find((x) => x.userId === env.id(M1)).excepcion, '');
  });

  test('sin motivo, o con un motivo demasiado largo, la autorización es DATOS', () => {
    const env = entorno();
    okG(env, M1, semana.mie);
    esError(crearG(env, 'eap2@demo.es', semana.mie, { autorizarExcepcion: true }), 'DATOS');
    esError(crearG(env, 'eap2@demo.es', semana.mie, { autorizarExcepcion: true, motivoExcepcion: '   ' }), 'DATOS');
    esError(crearG(env, 'eap2@demo.es', semana.mie, { autorizarExcepcion: true, motivoExcepcion: 'a'.repeat(201) }), 'DATOS');
    esError(crearG(env, 'eap2@demo.es', semana.mie, { motivoExcepcion: 'motivo sin autorizar' }), 'REQUIERE_AUTORIZACION');
    assert.equal(env.filas('Guardias').filter((g) => g.userId === env.id('eap2@demo.es')).length, 0);
  });

  test('un usuario sin permisos no puede autorizar nada', () => {
    const env = entorno();
    okG(env, M1, semana.mie);
    esError(env.as(M2, 'guardias.crear', { userId: env.id('eap2@demo.es'), fecha: semana.mie, tipoId: env.tipoPara(semana.mie).id,
      autorizarExcepcion: true, motivoExcepcion: 'x' }), 'PERMISO');
  });

  test('otro EAP, otra categoría, personal sin EAP o EVITAR_COINCIDENCIA_CENTRO=no: sin aviso', () => {
    const env = entorno();
    okG(env, M1, semana.mie);
    assert.equal(crearG(env, M2, semana.mie).ok, true, 'medico2 es de Sur');
    assert.equal(crearG(env, ENF1, semana.mie).ok, true, 'enfermera1 es de Norte pero de otra categoría');
    assert.equal(crearG(env, M3, semana.mie).ok, true, 'medico3 (AC) no tiene EAP');
    assert.equal(crearG(env, M4, semana.mie).ok, true, 'medico4 (AC) no tiene EAP');
    // autorizar sin que haga falta no deja excepción
    const g = okG(env, MIR, semana.mie, { autorizarExcepcion: true, motivoExcepcion: 'innecesaria' });
    assert.equal(g.excepcion, '');
    env.config('EVITAR_COINCIDENCIA_CENTRO', 'no');
    assert.equal(crearG(env, 'eap2@demo.es', semana.mie).ok, true);
  });

  test('la coincidencia se vuelve a evaluar al cambiar la asignación de una guardia', () => {
    const env = entorno();
    okG(env, M1, semana.mie);
    const g = okG(env, 'eap2@demo.es', semana.jue);
    const datos = { id: g.id, userId: g.userId, fecha: semana.mie, tipoId: g.tipoId };
    esError(env.as(ADM, 'guardias.actualizar', datos), 'REQUIERE_AUTORIZACION');
    const r = env.ok(ADM, 'guardias.actualizar', Object.assign({ autorizarExcepcion: true, motivoExcepcion: 'ok del Jefe de Zona' }, datos));
    assert.equal(r.excepcion, 'ok del Jefe de Zona');
  });
});

// ===================== Cap. IV.3-4: cómputo =====================

describe('Cap. IV: cómputo por persona (trimestres, libranzas, meses)', () => {
  const env = crear();
  // medico2 (EAP, Sur): 8 domingos, 1 sábado, 6 laborables en julio, 1 festivo entre semana
  const domingos = ['2026-06-07', '2026-06-14', '2026-06-21', '2026-06-28', '2026-07-05', '2026-07-12', '2026-07-19', '2026-07-26'];
  sembrar(env, M2, [...domingos, '2026-06-06', '2026-07-01', '2026-07-03', '2026-07-07', '2026-07-09', '2026-07-14', '2026-07-16', '2026-10-12']);
  // medico3 (AC): 3 laborables en marzo (51 h, por debajo de 136 h), 6 festivos en febrero (144 h), 1 guardia futura
  sembrar(env, M3, ['2026-03-02', '2026-03-04', '2026-03-06', '2026-02-01', '2026-02-07', '2026-02-08', '2026-02-14', '2026-02-15', '2026-02-21', '2026-07-08']);
  // enfermero2 (EAP): 18 sábados = 432 h
  sembrar(env, ENF2, Array.from({ length: 18 }, (_, i) => dia('2026-01-03', 7 * i)));
  const resumen = (email, datos) => env.ok(email, 'computo.resumen', datos || { anio: 2026 });
  const fila = (email, datos) => resumen(ADM, datos).personas.find((p) => p.id === env.id(email));

  test('un usuario solo ve su propio cómputo; administración ve a todo el personal que hace guardias', () => {
    const r = resumen(M2);
    assert.equal(r.anio, '2026');
    assert.deepEqual(r.personas.map((p) => p.id), [env.id(M2)]);
    const a = resumen(ADM);
    const haceGuardias = env.filas('Usuarios').filter((u) => u.activo === '1' && u.tipoPersonal !== 'ninguno').length;
    assert.equal(a.personas.length, haceGuardias, 'todos salvo el superadministrador (no hace guardias)');
    assert.ok(!a.personas.some((p) => p.id === env.id(SA)));
    assert.deepEqual(r.personas[0], a.personas.find((p) => p.id === env.id(M2)));
    assert.equal(resumen(SA).personas.length, haceGuardias);
    assert.deepEqual(Object.keys(r.reglas).sort(), ['acMaxMes', 'acMinMes', 'festivosLibranzaAnual', 'guardiasTrimestreLibranza']);
    assert.deepEqual(r.reglas, { guardiasTrimestreLibranza: 7, festivosLibranzaAnual: 6, acMinMes: 136, acMaxMes: 210 });
  });

  test('guardias, horas y libranzas por trimestre (tope de 7 con libranza)', () => {
    const p = fila(M2);
    assert.equal(p.guardias, 16);
    assert.equal(p.horas, 342);
    assert.deepEqual(p.trimestres, [
      { guardias: 0, horas: 0, conLibranza: 0 },
      { guardias: 5, horas: 120, conLibranza: 5 },
      { guardias: 10, horas: 198, conLibranza: 7 }, // 10 guardias, solo 7 generan libranza
      { guardias: 1, horas: 24, conLibranza: 1 }
    ]);
  });

  test('domingos y festivos del año (los sábados no cuentan) con tope de 6 libranzas adicionales', () => {
    const p = fila(M2);
    assert.equal(p.domingosFestivos, 9); // 8 domingos + el festivo del 12-oct
    assert.equal(p.festivosConLibranza, 6);
  });

  test('horas por mes, límite, ampliación y exención', () => {
    const p = fila(M2);
    assert.deepEqual(p.meses, [0, 0, 0, 0, 0, 120, 198, 0, 0, 24, 0, 0]);
    assert.equal(p.limite, 425);
    assert.equal(p.ampliacion, false);
    assert.equal(p.exento, false);
    assert.deepEqual(p.avisos, []);
    assert.equal(p.centro, S);
    assert.equal(p.tipoPersonal, 'eap');
    const m1 = fila(M1);
    assert.deepEqual([m1.limite, m1.ampliacion], [600, true]);
    const m5 = fila(M5);
    assert.equal(m5.exento, true);
    assert.equal(fila(M5, { anio: 2028 }).exento, false);
    assert.equal(fila(MIR).limite, null);
    assert.equal(fila(M3).limite, 2297);
  });

  test('aviso por superar el máximo anual', () => {
    const p = fila(ENF2);
    assert.equal(p.horas, 432);
    assert.deepEqual(p.avisos, ['Supera el máximo anual.']);
  });

  test('contratos de AC: aviso del mínimo mensual (136 h) solo en meses pasados con horas', () => {
    const p = fila(M3);
    assert.equal(p.meses[1], 144); // febrero: cumple
    assert.equal(p.meses[2], 51); // marzo: no llega
    assert.equal(p.meses[6], 17); // julio: futuro, no avisa
    assert.equal(p.avisos.length, 1);
    assert.match(p.avisos[0], /Mes 3: 51 h, por debajo de las 136 h/);
    // al avanzar el reloj hasta agosto, julio (17 h) pasa a avisar
    const e2 = crear();
    sembrar(e2, M3, ['2026-07-08']);
    e2.avanzar(70 * 24 * HORA);
    e2.tokens[ADM] = e2.loginOk(ADM); // la sesión caduca por inactividad
    assert.match(e2.ok(ADM, 'computo.resumen', { anio: 2026 }).personas.find((x) => x.id === e2.id(M3)).avisos[0], /Mes 7: 17 h/);
  });

  test('año por defecto, año inválido y otro año', () => {
    assert.equal(env.ok(M2, 'computo.resumen', {}).anio, '2026');
    for (const anio of ['x', 'abc', 99999]) esError(env.as(M2, 'computo.resumen', { anio }), 'DATOS');
    assert.equal(resumen(M2, { anio: 2027 }).personas[0].guardias, 0);
  });
});

// ===================== Cap. VI: permutas =====================

describe('Cap. VI: permutas', () => {
  function escenario() {
    const env = crear();
    env.G1 = env.guardia(M1, '2026-06-10'); // medico1 (Norte), miércoles laborable
    env.G2 = env.guardia(M2, '2026-06-12'); // medico2 (Sur), viernes laborable
    env.proponer = (extra) => env.as(M1, 'cambios.crear', Object.assign({ tipo: 'intercambio', guardiaOrigenId: env.G1.id,
      destinatarioId: env.id(M2), guardiaDestinoId: env.G2.id }, extra || {}));
    return env;
  }

  test('las cesiones están desactivadas por defecto; solo se permite la permuta', () => {
    const env = escenario();
    const r = esError(env.as(M1, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M2) }), 'REGLAS');
    assert.match(r.error.mensaje, /permuta/);
    assert.equal(env.filas('Cambios').length, 0);
    assert.equal(env.proponer().ok, true);
  });

  test('las dos guardias de una permuta deben durar lo mismo', () => {
    const env = escenario();
    const festiva = env.guardia(M2, '2026-06-20'); // sábado, 24 h
    const r = esError(env.proponer({ guardiaDestinoId: festiva.id }), 'REGLAS');
    assert.match(r.error.mensaje, /17 h y 24 h/);
    assert.equal(env.filas('Cambios').length, 0);
    env.config('PERMUTA_MISMA_DURACION', 'no');
    assert.equal(env.proponer({ guardiaDestinoId: festiva.id }).ok, true);
  });

  test('flujo completo: proponer, el compañero acepta, administración aprueba y se intercambian los titulares', () => {
    const env = escenario();
    const c = env.proponer({ motivo: 'Congreso' });
    assert.equal(c.ok, true, JSON.stringify(c));
    assert.equal(c.datos.estado, 'pendiente_companero');
    assert.deepEqual(c.datos.avisos, []);
    env.ok(M2, 'cambios.responder', { id: c.datos.id, aceptar: true });
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1), 'aún no cambia');
    const a = env.ok(ADM, 'cambios.resolver', { id: c.datos.id, aprobar: true });
    assert.equal(a.estado, 'aprobado');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M2));
    assert.equal(env.guardiaFila(env.G2.id).userId, env.id(M1));
    assert.equal(env.guardiaFila(env.G1.id).excepcion, '');
    assert.deepEqual(env.ok(M1, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' }).map((g) => g.id), [env.G2.id]);
    assert.deepEqual(env.ok(M2, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' }).map((g) => g.id), [env.G1.id]);
  });

  test('permuta de dos guardias de festivo (24 h)', () => {
    const env = crear();
    const a = env.guardia(M1, '2026-06-20'), b = env.guardia(M2, '2026-06-27');
    const c = env.ok(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: a.id, destinatarioId: env.id(M2), guardiaDestinoId: b.id });
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    env.ok(ADM, 'cambios.resolver', { id: c.id, aprobar: true });
    assert.equal(env.guardiaFila(a.id).userId, env.id(M2));
    assert.equal(env.guardiaFila(b.id).userId, env.id(M1));
  });

  test('las reglas se revalidan al proponer: el descanso de quien recibe la guardia', () => {
    const env = crear();
    const g1 = env.guardia(M1, '2026-06-10'); // miércoles
    const g2 = env.guardia(M2, '2026-06-24');
    env.guardia(M2, '2026-06-11'); // jueves 15:00: solo 7 h después de terminar la del miércoles
    const r = esError(env.as(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: g1.id, destinatarioId: env.id(M2),
      guardiaDestinoId: g2.id }), 'REGLAS'); // medico2 recibiría la del miércoles sin descanso
    assert.match(r.error.mensaje, /descanso obligatorio/);
  });

  test('las reglas se revalidan al aceptar: el límite de horas que cambia tras la propuesta', () => {
    const env = escenario();
    env.guardia(M2, '2026-06-24'); // medico2: 34 h en total con G2
    const c = env.proponer().datos;
    env.config('LIMITE_EAP', 20); // la permuta no aumenta las horas de nadie, pero medico2 ya está por encima de 20 h
    const r = esError(env.as(M2, 'cambios.responder', { id: c.id, aceptar: true }), 'REGLAS');
    assert.match(r.error.mensaje, /máximo anual de 20 h/);
    assert.equal(env.cambioFila(c.id).estado, 'pendiente_companero');
  });

  test('las reglas se revalidan al aprobar: límite superado tras la propuesta', () => {
    const env = escenario();
    env.guardia(M2, '2026-06-24');
    const c = env.proponer().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    env.config('LIMITE_EAP', 20);
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'REGLAS');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
    assert.equal(env.guardiaFila(env.G2.id).userId, env.id(M2));
    assert.equal(env.cambioFila(c.id).estado, 'pendiente_admin');
    env.config('LIMITE_EAP', 425);
    assert.equal(env.ok(ADM, 'cambios.resolver', { id: c.id, aprobar: true }).estado, 'aprobado');
  });

  test('las reglas se revalidan: el descanso exigido sube tras la propuesta (al aceptar y al aprobar)', () => {
    const mk = () => {
      const env = crear();
      const g1 = env.guardia(M1, '2026-06-10');
      env.guardia(M2, '2026-06-12'); // 31 h después de g1
      const g2 = env.guardia(M2, '2026-06-24');
      const c = env.ok(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: g1.id, destinatarioId: env.id(M2), guardiaDestinoId: g2.id });
      return { env, c, g1, g2 };
    };
    const a = mk();
    a.env.config('DESCANSO_HORAS', 48);
    esError(a.env.as(M2, 'cambios.responder', { id: a.c.id, aceptar: true }), 'REGLAS');
    const b = mk();
    b.env.ok(M2, 'cambios.responder', { id: b.c.id, aceptar: true });
    b.env.config('DESCANSO_HORAS', 48);
    esError(b.env.as(ADM, 'cambios.resolver', { id: b.c.id, aprobar: true }), 'REGLAS');
    assert.equal(b.env.guardiaFila(b.g1.id).userId, b.env.id(M1));
    assert.equal(b.env.guardiaFila(b.g2.id).userId, b.env.id(M2));
  });

  test('la coincidencia de EAP se avisa al proponer y exige autorización expresa al aprobar', () => {
    const env = escenario();
    persona(env, 'norte@demo.es', { centro: N });
    const nueva = env.guardia(M2, '2026-06-24'); // medico2 (Sur)
    okG(env, 'norte@demo.es', '2026-06-24'); // coincide con la guardia anterior, pero son de EAP distinto
    // medico1 (Norte) recibiría la del 24-jun, coincidiendo con la persona de Norte
    const c = env.as(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M2), guardiaDestinoId: nueva.id });
    assert.equal(c.ok, true, JSON.stringify(c));
    assert.equal(c.datos.avisos.length, 1);
    assert.match(c.datos.avisos[0], /Coincide con norte/);
    env.ok(M2, 'cambios.responder', { id: c.datos.id, aceptar: true });
    esError(env.as(ADM, 'cambios.resolver', { id: c.datos.id, aprobar: true }), 'REQUIERE_AUTORIZACION');
    esError(env.as(ADM, 'cambios.resolver', { id: c.datos.id, aprobar: true, autorizarExcepcion: true }), 'DATOS');
    assert.equal(env.cambioFila(c.datos.id).estado, 'pendiente_admin');
    assert.equal(env.guardiaFila(nueva.id).userId, env.id(M2));
    const r = env.ok(ADM, 'cambios.resolver', { id: c.datos.id, aprobar: true, autorizarExcepcion: true, motivoExcepcion: 'Conforme el Jefe de Zona' });
    assert.equal(r.estado, 'aprobado');
    assert.equal(env.guardiaFila(nueva.id).userId, env.id(M1));
    assert.equal(env.guardiaFila(nueva.id).excepcion, 'Conforme el Jefe de Zona');
    assert.equal(env.guardiaFila(env.G1.id).excepcion, 'Conforme el Jefe de Zona');
    assert.ok(env.filas('Auditoria').some((x) => x.accion === 'excepcion_autorizada'));
  });

  test('rechazar una permuta con avisos no necesita autorización', () => {
    const env = escenario();
    persona(env, 'norte@demo.es', { centro: N });
    const nueva = env.guardia(M2, '2026-06-24');
    okG(env, 'norte@demo.es', '2026-06-24');
    const c = env.ok(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M2), guardiaDestinoId: nueva.id });
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    assert.equal(env.ok(ADM, 'cambios.resolver', { id: c.id, aprobar: false }).estado, 'rechazado');
  });

  test('un solapamiento con otras guardias de quien recibe se rechaza como REGLAS', () => {
    const env = escenario();
    env.guardia(M2, '2026-06-10'); // medico2 ya tiene una guardia el mismo miércoles
    esError(env.proponer(), 'REGLAS');
  });

  test('las guardias de un cuadrante provisional (periodo en borrador) no se pueden permutar hasta publicarlo', () => {
    const env = crear();
    const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
    const a = env.guardia(M1, '2026-07-08'), b = env.guardia(M2, '2026-07-10');
    const propuesta = () => env.as(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: a.id, destinatarioId: env.id(M2), guardiaDestinoId: b.id });
    const r = esError(propuesta(), 'REGLAS');
    assert.match(r.error.mensaje, /provisional/);
    assert.equal(env.filas('Cambios').length, 0);
    env.ok(ADM, 'periodos.publicar', { id: p.id });
    const c = propuesta();
    assert.equal(c.ok, true, JSON.stringify(c));
    // volver a poner el periodo en borrador impide aceptar y aprobar
    env.ok(ADM, 'periodos.publicar', { id: p.id, publicar: false });
    esError(env.as(M2, 'cambios.responder', { id: c.datos.id, aceptar: true }), 'REGLAS');
  });

  test('con una sola guardia en un periodo en borrador tampoco se puede permutar', () => {
    const env = escenario();
    const fuera = env.guardia(M2, '2026-07-10');
    env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
    esError(env.proponer({ guardiaDestinoId: fuera.id }), 'REGLAS');
    assert.equal(env.proponer().ok, true, 'las guardias de junio no están en ningún periodo en borrador');
  });

  test('un residente solo puede permutar con otro residente', () => {
    const env = crear();
    persona(env, 'mir2@demo.es', { centro: N, tipoPersonal: 'residente' });
    conSesion(env, 'mir2@demo.es');
    // supervisores de plantilla de Medicina en el mismo turno
    env.guardia(M3, '2026-06-10');
    env.guardia(M4, '2026-06-17');
    env.guardia(M2, '2026-06-24');
    const r1 = env.guardia(MIR, '2026-06-10'), r2 = env.guardia('mir2@demo.es', '2026-06-17');
    const staff = env.guardia(M1, '2026-06-24');
    // residente <-> plantilla
    esError(env.as(MIR, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: r1.id, destinatarioId: env.id(M1), guardiaDestinoId: staff.id }), 'REGLAS');
    esError(env.as(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: staff.id, destinatarioId: env.id(MIR), guardiaDestinoId: r1.id }), 'REGLAS');
    // residente <-> residente (cada guardia sigue supervisada)
    const c = env.as(MIR, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: r1.id, destinatarioId: env.id('mir2@demo.es'), guardiaDestinoId: r2.id });
    assert.equal(c.ok, true, JSON.stringify(c));
    env.ok('mir2@demo.es', 'cambios.responder', { id: c.datos.id, aceptar: true });
    env.ok(ADM, 'cambios.resolver', { id: c.datos.id, aprobar: true });
    assert.equal(env.guardiaFila(r1.id).userId, env.id('mir2@demo.es'));
    assert.equal(env.guardiaFila(r2.id).userId, env.id(MIR));
  });
});

// ===================== Cap. VII: residentes =====================

describe('Cap. VII: residentes (MIR/EIR)', () => {
  test('una guardia de residente exige un profesional de plantilla de su categoría en el mismo turno', () => {
    const env = crear();
    const r = esError(crearG(env, MIR, semana.mie), 'REGLAS');
    assert.match(r.error.mensaje, /no es personal estructural/);
    assert.equal(env.filas('Guardias').length, 0);
    okG(env, M1, semana.mie);
    const g = okG(env, MIR, semana.mie); // mismo EAP: no es coincidencia entre plantilla
    assert.equal(g.excepcion, '');
  });

  test('con un supervisor de otra categoría, de otro residente, o sin solape real, no vale', () => {
    const env = crear();
    persona(env, 'mir2@demo.es', { centro: N, tipoPersonal: 'residente' });
    okG(env, ENF1, semana.mie); // otra categoría
    esError(crearG(env, MIR, semana.mie), 'REGLAS');
    okG(env, M1, semana.vie); // termina el sábado 08:00
    esError(crearG(env, MIR, semana.sab), 'REGLAS'); // el residente empezaría a las 08:00: no hay solape
    // un residente no supervisa a otro residente
    const x = env.tipoPara(semana.mie);
    esError(env.as(ADM, 'guardias.crear', { userId: env.id('mir2@demo.es'), fecha: semana.mie, tipoId: x.id }), 'REGLAS');
  });

  test('basta un profesional de AC de la misma categoría; un supervisor desactivado ya no cuenta', () => {
    const env = crear();
    okG(env, M3, semana.mie); // medico3 es AC
    assert.equal(crearG(env, MIR, semana.mie).ok, true);
    // un supervisor desactivado ya no cuenta
    okG(env, M4, semana.vie);
    assert.equal(actualizar(env, M4, { activo: false }).ok, true);
    esError(crearG(env, MIR, semana.vie), 'REGLAS');
  });

  test('los residentes no tienen límite anual de EAP (lo fija la Unidad Docente)', () => {
    const env = crear();
    const sabs = Array.from({ length: 20 }, (_, i) => dia('2026-06-06', 7 * i)); // 480 h
    sembrar(env, M3, sabs);
    sembrar(env, MIR, sabs.slice(0, 19));
    assert.equal(crearG(env, MIR, sabs[19]).ok, true);
    assert.equal(env.ok(ADM, 'computo.resumen', { anio: 2026 }).personas.find((p) => p.id === env.id(MIR)).limite, null);
  });
});

// ===================== Cap. VIII: exenciones y personas que no hacen guardias =====================

describe('Cap. VIII: exención por edad, y personal que no realiza guardias', () => {
  test('el exento de un año no puede recibir guardias ese año, pero sí otro', () => {
    const env = crear(); // medico5 exento en 2026 (semilla)
    const r = esError(crearG(env, M5, semana.mie), 'REGLAS');
    assert.match(r.error.mensaje, /exención de guardias en 2026/);
    esError(crearG(env, M5, '2026-12-31'), 'REGLAS');
    assert.equal(crearG(env, M5, '2028-01-04').ok, true, 'el año 2028 no está exento');
  });

  test('administración concede y retira la exención', () => {
    const env = crear();
    env.ok(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2027', exento: true, nota: 'Mayor de 55 años' });
    esError(crearG(env, M2, '2027-02-02'), 'REGLAS');
    assert.equal(crearG(env, M2, '2026-07-02').ok, true, 'solo ese año');
    const l = env.ok(ADM, 'limites.listar', { anio: 2027 }).find((x) => x.userId === env.id(M2));
    assert.deepEqual([l.exento, l.nota], [true, 'Mayor de 55 años']);
    env.ok(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2027', exento: false });
    assert.equal(crearG(env, M2, '2027-02-02').ok, true);
  });

  test('la exención también bloquea cambiar una guardia a una persona exenta y las permutas', () => {
    const env = crear();
    const g = okG(env, M1, semana.mie);
    esError(env.as(ADM, 'guardias.actualizar', { id: g.id, userId: env.id(M5), fecha: semana.mie, tipoId: g.tipoId }), 'REGLAS');
    const h = okG(env, M2, semana.vie);
    env.ok(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2026', exento: true });
    esError(env.as(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: g.id, destinatarioId: env.id(M2), guardiaDestinoId: h.id }), 'REGLAS');
  });

  test('el personal de tipo «ninguno» (p. ej. el superadministrador) no puede hacer guardias', () => {
    const env = crear();
    const r = esError(crearG(env, SA, semana.mie), 'REGLAS');
    assert.match(r.error.mensaje, /no realiza guardias/);
    // ni siquiera con una autorización
    esError(crearG(env, SA, semana.mie, { autorizarExcepcion: true, motivoExcepcion: 'x' }), 'REGLAS');
  });
});

// ===================== Cap. VI: incidencias =====================

describe('Cap. VI: incidencias en una guardia', () => {
  function escenario() {
    const env = crear();
    env.G1 = env.guardia(M1, '2026-06-10');
    env.G2 = env.guardia(M2, '2026-06-12');
    env.incidencia = (email, extra) => env.as(email, 'incidencias.crear', Object.assign({ guardiaId: env.G1.id, causa: 'it' }, extra || {}));
    return env;
  }

  test('el titular comunica una incidencia: se avisa a administración y queda abierta', () => {
    const env = escenario();
    env.correos.length = 0;
    const r = env.incidencia(M1, { causa: 'ingreso', detalle: 'Ingreso urgente' });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.datos.estado, 'abierta');
    assert.equal(r.datos.causa, 'ingreso');
    assert.equal(r.datos.causaTexto, 'Ingreso hospitalario');
    assert.equal(r.datos.titular.id, env.id(M1));
    assert.equal(r.datos.guardia.id, env.G1.id);
    assert.equal(r.datos.sustituto, null);
    const avisados = env.correos.map((m) => m.to).sort();
    assert.deepEqual(avisados, [ADM, SA].sort());
    assert.ok(env.correos.every((m) => /Incidencia/.test(m.subject)));
    assert.ok(env.filas('Auditoria').some((a) => a.accion === 'incidencia_comunicada'));
    assert.equal(env.ok(M1, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' })[0].incidencia, true);
    assert.equal(env.ok(M2, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' })[0].incidencia, false);
  });

  test('causas válidas: it, ingreso, familiar y otra; cualquier otra es DATOS', () => {
    const env = crear();
    const fechas = ['2026-06-10', '2026-06-12', '2026-06-15', '2026-06-17'];
    ['it', 'ingreso', 'familiar', 'otra'].forEach((causa, i) => {
      const g = env.guardia(M1, fechas[i]);
      assert.equal(env.as(M1, 'incidencias.crear', { guardiaId: g.id, causa }).ok, true, causa);
    });
    const g = env.guardia(M1, '2026-06-19');
    for (const causa of ['vacaciones', 'IT', '', undefined, null, {}]) {
      esError(env.as(M1, 'incidencias.crear', { guardiaId: g.id, causa }), 'DATOS');
    }
    esError(env.as(M1, 'incidencias.crear', { guardiaId: g.id, causa: 'it', detalle: 'a'.repeat(301) }), 'DATOS');
    esError(env.as(M1, 'incidencias.crear', { guardiaId: g.id, causa: 'it', detalle: {} }), 'DATOS');
    esError(env.as(M1, 'incidencias.crear', { guardiaId: 'x', causa: 'it' }), 'DATOS');
    assert.equal(env.filas('Incidencias').length, 4);
  });

  test('la causa solo admite cadenas propias de la lista: ni claves heredadas del prototipo ni otros tipos', () => {
    const env = escenario();
    for (const causa of ['toString', '__proto__', 'constructor', 'hasOwnProperty', ['it'], 1]) {
      esError(env.incidencia(M1, { causa }), 'DATOS');
    }
    assert.equal(env.filas('Incidencias').length, 0);
  });

  test('solo sobre guardias propias (tampoco como administración), no pasadas, y una abierta por guardia', () => {
    const env = escenario();
    esError(env.incidencia(M2), 'PERMISO');
    esError(env.incidencia(ADM), 'PERMISO');
    esError(env.as(M1, 'incidencias.crear', { guardiaId: ID0, causa: 'it' }), 'PERMISO');
    const pasada = env.guardia(M1, '2026-05-20');
    esError(env.as(M1, 'incidencias.crear', { guardiaId: pasada.id, causa: 'it' }), 'DATOS');
    assert.equal(env.incidencia(M1).ok, true);
    esError(env.incidencia(M1, { causa: 'otra' }), 'DUPLICADO');
    assert.equal(env.filas('Incidencias').length, 1);
    esError(env.llamar('incidencias.crear', { guardiaId: env.G1.id, causa: 'it' }), 'NO_AUTENTICADO');
  });

  test('las permutas pendientes sobre esa guardia se anulan', () => {
    const env = escenario();
    const c = env.ok(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M2), guardiaDestinoId: env.G2.id });
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    assert.equal(env.incidencia(M1).ok, true);
    assert.equal(env.cambioFila(c.id).estado, 'anulado');
    assert.equal(env.cambioFila(c.id).resueltoPor, env.id(M1));
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ESTADO');
    // la guardia de la otra persona queda libre para otras propuestas
    assert.equal(env.guardiaFila(env.G2.id).userId, env.id(M2));
  });

  test('incidencias.listar: cada usuario ve las suyas; administración, todas', () => {
    const env = escenario();
    env.incidencia(M1);
    env.as(M2, 'incidencias.crear', { guardiaId: env.G2.id, causa: 'familiar' });
    assert.deepEqual(env.ok(M1, 'incidencias.listar', {}).map((i) => i.titular.id), [env.id(M1)]);
    assert.deepEqual(env.ok(M2, 'incidencias.listar', {}).map((i) => i.titular.id), [env.id(M2)]);
    assert.deepEqual(env.ok(M3, 'incidencias.listar', {}), []);
    assert.equal(env.ok(ADM, 'incidencias.listar', {}).length, 2);
    assert.ok(!/@demo\.es|pass/i.test(JSON.stringify(env.ok(M2, 'incidencias.listar', {}))));
  });

  test('incidencias.resolver con sustituto: la guardia pasa a él, se le avisa y la incidencia queda cubierta', () => {
    const env = escenario();
    const inc = env.incidencia(M1).datos;
    env.correos.length = 0;
    const r = env.ok(ADM, 'incidencias.resolver', { id: inc.id, sustitutoId: env.id(M3), comentario: 'Cubre Jorge' });
    assert.equal(r.estado, 'cubierta');
    assert.equal(r.sustituto.id, env.id(M3));
    assert.equal(r.comentario, 'Cubre Jorge');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M3));
    assert.ok(env.correos.some((m) => m.to === M3 && /asignado/.test(m.subject)));
    assert.deepEqual(env.ok(M3, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' }).map((g) => g.id), [env.G1.id]);
    assert.equal(env.ok(M3, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' })[0].incidencia, false);
    esError(env.as(ADM, 'incidencias.resolver', { id: inc.id, sustitutoId: env.id(M4) }), 'ESTADO');
  });

  test('el sustituto debe cumplir todas las reglas; la incidencia sigue abierta si falla', () => {
    const env = escenario();
    persona(env, 'baja@demo.es', { centro: S });
    const inc = env.incidencia(M1).datos;
    const resolver = (sustitutoId, extra) => env.as(ADM, 'incidencias.resolver', Object.assign({ id: inc.id, sustitutoId }, extra || {}));
    const r = esError(resolver(env.id(MIR)), 'REGLAS');
    assert.match(r.error.mensaje, /residente/);
    esError(resolver(env.id(ENF1)), 'DATOS'); // otra categoría
    esError(resolver(env.id(M1)), 'DATOS'); // el propio titular
    esError(resolver(ID0), 'DATOS');
    esError(resolver(undefined), 'DATOS');
    esError(resolver(env.id(M5)), 'REGLAS'); // exento
    esError(resolver(env.id(SA)), 'REGLAS'); // no hace guardias
    okG(env, M4, '2026-06-10');
    esError(resolver(env.id(M4)), 'REGLAS'); // ya tiene una guardia solapada
    assert.equal(actualizar(env, 'baja@demo.es', { activo: false }).ok, true);
    esError(resolver(env.id('baja@demo.es')), 'REGLAS');
    esError(env.as(M2, 'incidencias.resolver', { id: inc.id, sustitutoId: env.id(M3) }), 'PERMISO');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
    assert.equal(env.filas('Incidencias')[0].estado, 'abierta');
  });

  test('un sustituto con coincidencia de EAP necesita autorización con motivo', () => {
    const env = crear();
    persona(env, 'x@demo.es', { centro: N });
    persona(env, 'y@demo.es', { centro: N });
    const g = env.guardia(M2, '2026-06-10'); // medico2 (Sur)
    okG(env, 'x@demo.es', '2026-06-10'); // Norte, Medicina
    env.ok(M2, 'incidencias.crear', { guardiaId: g.id, causa: 'it' });
    const inc = env.filas('Incidencias')[0];
    esError(env.as(ADM, 'incidencias.resolver', { id: inc.id, sustitutoId: env.id('y@demo.es') }), 'REQUIERE_AUTORIZACION');
    esError(env.as(ADM, 'incidencias.resolver', { id: inc.id, sustitutoId: env.id('y@demo.es'), autorizarExcepcion: true }), 'DATOS');
    const r = env.ok(ADM, 'incidencias.resolver', { id: inc.id, sustitutoId: env.id('y@demo.es'), autorizarExcepcion: true, motivoExcepcion: 'Única persona disponible' });
    assert.equal(r.estado, 'cubierta');
    assert.equal(env.guardiaFila(g.id).excepcion, 'Única persona disponible');
    assert.equal(env.guardiaFila(g.id).userId, env.id('y@demo.es'));
  });

  test('incidencias.resolver con anular=true la cierra sin tocar la guardia; las permutas pendientes se anulan al cubrir', () => {
    const env = escenario();
    const inc = env.incidencia(M1).datos;
    const r = env.ok(ADM, 'incidencias.resolver', { id: inc.id, anular: true, comentario: 'Se reincorpora' });
    assert.equal(r.estado, 'anulada');
    assert.equal(r.sustituto, null);
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
    assert.equal(env.ok(M1, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' })[0].incidencia, false);
    // se puede abrir otra después de cerrada la anterior
    assert.equal(env.incidencia(M1, { causa: 'otra' }).ok, true);
    esError(env.as(ADM, 'incidencias.resolver', { id: ID0, anular: true }), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'incidencias.resolver', { anular: true }), 'DATOS');
  });

  test('guardias.candidatos: solo plantilla válida de la misma categoría, nunca el titular, ordenada por carga', () => {
    const env = escenario();
    persona(env, 'extra@demo.es', { centro: N });
    okG(env, M2, '2026-06-17'); okG(env, M2, '2026-06-19'); // medico2: 3 guardias (51 h)
    okG(env, M3, '2026-06-24'); // medico3 (AC): 17 h
    okG(env, ENF1, '2026-06-10'); // otra categoría: irrelevante
    const r = env.ok(ADM, 'guardias.candidatos', { id: env.G1.id });
    const ids = r.map((c) => c.id);
    assert.ok(!ids.includes(env.id(M1)), 'no se ofrece al titular');
    assert.ok(!ids.includes(env.id(MIR)), 'ni residentes');
    assert.ok(!ids.includes(env.id(SA)), 'ni personal que no hace guardias');
    assert.ok(!ids.includes(env.id(M5)), 'ni exentos');
    assert.ok(!ids.includes(env.id(ENF1)), 'ni otras categorías');
    assert.deepEqual(ids.slice().sort(), [M2, M3, M4, 'medico6@demo.es', 'extra@demo.es'].map((e) => env.id(e)).sort());
    // por menos carga relativa: sin guardias (AC 0 %, EAP 0 %), luego medico3 (17/2297), luego medico2 (51/425)
    const orden = ids.map((id) => Object.keys(env.usuarios).find((e) => env.usuarios[e].id === id));
    assert.deepEqual(orden.slice(0, 3).sort(), [M4, 'medico6@demo.es', 'extra@demo.es'].sort());
    assert.deepEqual(orden.slice(3), [M3, M2]);
    const m2 = r.find((c) => c.id === env.id(M2));
    assert.deepEqual([m2.horasAnio, m2.limite, m2.tipoPersonal], [51, 425, 'eap']);
    assert.deepEqual(Object.keys(m2).sort(), ['avisos', 'centro', 'horasAnio', 'id', 'limite', 'nombre', 'tipoPersonal']);
  });

  test('guardias.candidatos excluye a quien incumpliría una regla y marca los avisos de coincidencia', () => {
    const env = escenario();
    okG(env, M3, '2026-06-10'); // solapada
    okG(env, M4, '2026-06-09'); // descanso insuficiente
    persona(env, 'norte@demo.es', { centro: N });
    persona(env, 'otro@demo.es', { centro: N });
    const g = env.guardia(M2, '2026-06-24'); // medico2 (Sur)
    okG(env, 'norte@demo.es', '2026-06-24');
    const r = env.ok(ADM, 'guardias.candidatos', { id: g.id });
    assert.ok(!r.some((c) => c.id === env.id(M2)));
    assert.deepEqual(r.find((c) => c.id === env.id('otro@demo.es')).avisos.length, 1);
    assert.equal(r.find((c) => c.id === env.id(M3)).avisos.length, 0);
    const r1 = env.ok(ADM, 'guardias.candidatos', { id: env.G1.id }).map((c) => c.id);
    assert.ok(!r1.includes(env.id(M3)), 'solapa');
    assert.ok(!r1.includes(env.id(M4)), 'sin descanso');
    esError(env.as(M2, 'guardias.candidatos', { id: g.id }), 'PERMISO');
    esError(env.as(ADM, 'guardias.candidatos', { id: ID0 }), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'guardias.candidatos', {}), 'DATOS');
  });
});

// ===================== Cap. I: periodos de planificación =====================

describe('Cap. I: periodos de planificación', () => {
  const periodos = (env) => env.ok(M1, 'config.datos', {}).periodos;

  test('crear, editar y validar', () => {
    const env = crear();
    const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Feb-jun 2027', desde: '2027-02-01', hasta: '2027-06-30', fechaLimite: '2026-11-15' });
    assert.equal(p.estado, 'borrador');
    assert.equal(p.fechaLimite, '2026-11-15');
    assert.equal(p.publicadoEn, '');
    const e = env.ok(ADM, 'periodos.guardar', { id: p.id, nombre: 'Feb-jun', desde: '2027-02-01', hasta: '2027-06-30' }); // no se solapa consigo mismo
    assert.equal(e.id, p.id);
    assert.equal(e.nombre, 'Feb-jun');
    assert.equal(e.fechaLimite, '');
    assert.equal(periodos(env).length, 1);
    for (const datos of [
      { nombre: '', desde: '2026-07-01', hasta: '2026-07-31' },
      { nombre: 'x', desde: '2026-07-31', hasta: '2026-07-01' },
      { nombre: 'x', desde: '2026-02-30', hasta: '2026-07-01' },
      { nombre: 'x', desde: '2026-07-01' },
      { nombre: 'x', desde: '2026-07-01', hasta: '2027-07-05' }, // más de un año
      { nombre: 'x', desde: '2026-07-01', hasta: '2026-07-31', fechaLimite: 'mañana' },
      { nombre: 'a'.repeat(81), desde: '2026-07-01', hasta: '2026-07-31' }
    ]) esError(env.as(ADM, 'periodos.guardar', datos), 'DATOS');
    esError(env.as(ADM, 'periodos.guardar', { id: ID0, nombre: 'x', desde: '2026-07-01', hasta: '2026-07-31' }), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'periodos.guardar', { id: 'x', nombre: 'x', desde: '2026-07-01', hasta: '2026-07-31' }), 'DATOS');
    assert.equal(periodos(env).length, 1);
  });

  test('dos periodos no pueden solaparse (ni un día), pero sí ser consecutivos', () => {
    const env = crear();
    const a = env.ok(ADM, 'periodos.guardar', { nombre: 'A', desde: '2026-07-01', hasta: '2026-07-31' });
    const r = esError(env.as(ADM, 'periodos.guardar', { nombre: 'B', desde: '2026-07-31', hasta: '2026-08-31' }), 'DATOS');
    assert.match(r.error.mensaje, /«A»/);
    esError(env.as(ADM, 'periodos.guardar', { nombre: 'B', desde: '2026-06-15', hasta: '2026-07-01' }), 'DATOS');
    esError(env.as(ADM, 'periodos.guardar', { nombre: 'B', desde: '2026-07-10', hasta: '2026-07-12' }), 'DATOS'); // contenido
    esError(env.as(ADM, 'periodos.guardar', { nombre: 'B', desde: '2026-06-01', hasta: '2026-12-31' }), 'DATOS'); // lo contiene
    const b = env.ok(ADM, 'periodos.guardar', { nombre: 'B', desde: '2026-08-01', hasta: '2026-08-31' });
    esError(env.as(ADM, 'periodos.guardar', { id: b.id, nombre: 'B', desde: '2026-07-31', hasta: '2026-08-31' }), 'DATOS');
    assert.equal(env.ok(ADM, 'periodos.guardar', { id: a.id, nombre: 'A2', desde: '2026-06-20', hasta: '2026-07-31' }).nombre, 'A2');
    assert.deepEqual(periodos(env).map((p) => p.nombre), ['A2', 'B']);
  });

  test('publicar envía un único correo con copia oculta a todo el personal activo', () => {
    const env = crear();
    const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
    assert.equal(actualizar(env, M2, { activo: false }).ok, true);
    env.correos.length = 0;
    const r = env.ok(ADM, 'periodos.publicar', { id: p.id });
    assert.equal(r.estado, 'publicado');
    assert.ok(r.publicadoEn);
    assert.equal(env.correos.length, 1);
    const m = env.correos[0];
    assert.match(m.subject, /Cuadrante definitivo publicado: Julio/);
    assert.equal(m.to, ADM);
    const bcc = m.bcc.split(',');
    assert.ok(bcc.includes(M1) && bcc.includes(M3) && bcc.includes(ENF1) && bcc.includes(SA));
    assert.ok(!bcc.includes(M2), 'las cuentas desactivadas no reciben el aviso');
    assert.equal(bcc.length, env.filas('Usuarios').filter((u) => u.activo === '1' && u.passHash).length);
    assert.ok(bcc.length >= 12);
    assert.ok(!/@demo\.es/.test(m.htmlBody));
    assert.ok(env.filas('Auditoria').some((a) => a.accion === 'periodo_publicado'));
    assert.equal(env.filas('Periodos')[0].publicadoPor, env.id(ADM));
  });

  test('despublicar vuelve a borrador sin enviar correo; solo los borradores se eliminan', () => {
    const env = crear();
    const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
    env.ok(ADM, 'periodos.publicar', { id: p.id });
    esError(env.as(ADM, 'periodos.eliminar', { id: p.id }), 'ESTADO');
    assert.equal(periodos(env).length, 1);
    env.correos.length = 0;
    const r = env.ok(ADM, 'periodos.publicar', { id: p.id, publicar: false });
    assert.equal(r.estado, 'borrador');
    assert.equal(r.publicadoEn, '');
    assert.equal(env.correos.length, 0);
    assert.deepEqual(env.ok(ADM, 'periodos.eliminar', { id: p.id }), { ok: true });
    assert.equal(periodos(env).length, 0);
    esError(env.as(ADM, 'periodos.eliminar', { id: p.id }), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'periodos.publicar', { id: ID0 }), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'periodos.publicar', {}), 'DATOS');
  });

  test('solo administración puede gestionar periodos', () => {
    const env = crear();
    const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
    esError(env.as(M1, 'periodos.guardar', { nombre: 'x', desde: '2026-09-01', hasta: '2026-09-30' }), 'PERMISO');
    esError(env.as(M1, 'periodos.publicar', { id: p.id }), 'PERMISO');
    esError(env.as(M1, 'periodos.eliminar', { id: p.id }), 'PERMISO');
    esError(env.as(M1, 'periodos.autocompletar', { id: p.id }), 'PERMISO');
    assert.equal(periodos(env)[0].estado, 'borrador');
    // todos pueden ver los periodos
    assert.equal(periodos(env).length, 1);
  });

  test('las guardias de un periodo en borrador se devuelven como provisionales; al publicar, ya no', () => {
    const env = crear();
    const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
    const dentro = env.guardia(M1, '2026-07-08'), fuera = env.guardia(M1, '2026-06-10');
    const listar = (email) => env.ok(email, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-08-31' });
    const prov = (email, id) => listar(email).find((g) => g.id === id).provisional;
    assert.equal(prov(M1, dentro.id), true);
    assert.equal(prov(M1, fuera.id), false);
    assert.equal(prov(ADM, dentro.id), true);
    env.ok(ADM, 'periodos.publicar', { id: p.id });
    assert.equal(prov(M1, dentro.id), false);
    env.ok(ADM, 'periodos.publicar', { id: p.id, publicar: false });
    assert.equal(prov(M1, dentro.id), true);
  });

  describe('generación automática de la propuesta', () => {
    /** Comprueba que el cuadrante resultante cumple todas las reglas de la Instrucción. */
    function verificar(env) {
      const usuarios = {};
      env.filas('Usuarios').forEach((u) => { usuarios[u.id] = u; });
      const festivos = new Set(env.filas('Festivos').map((f) => f.fecha));
      const limites = {};
      env.filas('Limites').forEach((l) => { limites[l.userId + '|' + l.anio] = l; });
      const porPersona = {};
      env.filas('Guardias').forEach((g) => { (porPersona[g.userId] = porPersona[g.userId] || []).push(g); });
      for (const uid of Object.keys(porPersona)) {
        const u = usuarios[uid];
        if (u.tipoPersonal === 'residente') continue; // guardias de residentes creadas a mano en algún test
        assert.ok(u.activo === '1' && u.tipoPersonal !== 'ninguno', `${u.email} no puede tener guardias automáticas`);
        const gs = porPersona[uid].sort((a, b) => (a.inicio < b.inicio ? -1 : 1));
        for (let i = 1; i < gs.length; i++) {
          assert.ok(gs[i - 1].fin <= gs[i].inicio, `${u.email}: solape ${gs[i - 1].inicio} / ${gs[i].inicio}`);
          assert.ok(horasEntre(gs[i - 1].fin, gs[i].inicio) >= 24, `${u.email}: descanso < 24 h entre ${gs[i - 1].fin} y ${gs[i].inicio}`);
        }
        const horas = {}, mes = {};
        gs.forEach((g) => {
          const h = horasEntre(g.inicio, g.fin);
          horas[g.inicio.substring(0, 4)] = (horas[g.inicio.substring(0, 4)] || 0) + h;
          mes[g.inicio.substring(0, 7)] = (mes[g.inicio.substring(0, 7)] || 0) + h;
          const finde = dow(g.fecha) === 0 || dow(g.fecha) === 6 || festivos.has(g.fecha);
          assert.equal(h, finde ? 24 : 17, `${g.fecha}: horas del tipo de día`);
          assert.equal(g.inicio.substring(11), finde ? '08:00' : '15:00');
          assert.equal(g.excepcion, '');
          const lim = limites[uid + '|' + g.inicio.substring(0, 4)];
          assert.ok(!(lim && lim.exento === '1'), `${u.email} está exento`);
        });
        for (const a of Object.keys(horas)) {
          const lim = limites[uid + '|' + a];
          const tope = u.tipoPersonal === 'ac' ? 2297 : (lim && Number(lim.horasMax)) || 425;
          assert.ok(horas[a] <= tope, `${u.email} supera ${tope} h en ${a}`);
        }
        if (u.tipoPersonal === 'ac') for (const m of Object.keys(mes)) assert.ok(mes[m] <= 210, `${u.email} supera 210 h en ${m}`);
      }
      // sin coincidencias del mismo EAP y categoría
      const todas = env.filas('Guardias');
      for (const a of todas) {
        for (const b of todas) {
          if (a.id >= b.id || !(a.inicio < b.fin && b.inicio < a.fin)) continue;
          const ua = usuarios[a.userId], ub = usuarios[b.userId];
          if (ua.tipoPersonal === 'residente' || ub.tipoPersonal === 'residente') continue;
          assert.ok(!(ua.centro && ua.centro === ub.centro && ua.categoria === ub.categoria), `coincidencia ${ua.email} / ${ub.email}`);
        }
      }
    }

    test('rellena cada día y categoría que puede sin incumplir ninguna regla', () => {
      const env = crear();
      const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
      const r = env.ok(ADM, 'periodos.autocompletar', { id: p.id });
      assert.equal(r.creadas, env.filas('Guardias').length);
      assert.equal(r.creadas + r.totalSinCubrir, 31 * 4, 'cada día y categoría se cubre o se informa');
      assert.ok(r.creadas > 40);
      assert.ok(r.sinCubrir.length <= 100 && r.sinCubrir.length === Math.min(100, r.totalSinCubrir));
      verificar(env);
      // Medicina y Enfermería (varias personas): todos los días cubiertos
      for (const cat of ['Medicina', 'Enfermería']) {
        const cubiertos = new Set(env.ok(ADM, 'guardias.listar', { desde: '2026-07-01', hasta: '2026-07-31', categoria: cat })
          .map((g) => g.fecha));
        for (let d = '2026-07-01'; d <= '2026-07-31'; d = dia(d, 1)) assert.ok(cubiertos.has(d), `${cat} sin cubrir el ${d}`);
      }
      // Celador y TES tienen una sola persona: el descanso impide cubrir todos los días
      assert.ok(r.sinCubrir.some((s) => /Celador|TES/.test(s)));
      assert.ok(!r.sinCubrir.some((s) => /Medicina|Enfermería/.test(s)));
      // las guardias son provisionales mientras el periodo siga en borrador
      assert.ok(env.ok(ADM, 'guardias.listar', { desde: '2026-07-01', hasta: '2026-07-31' }).every((g) => g.provisional));
      // la segunda ejecución no añade nada más
      const r2 = env.ok(ADM, 'periodos.autocompletar', { id: p.id });
      assert.equal(r2.creadas, 0);
      assert.equal(r2.totalSinCubrir, r.totalSinCubrir);
    });

    test('respeta lo ya asignado, las exenciones, residentes y las categorías pedidas', () => {
      const env = crear();
      const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-14' });
      okG(env, M1, '2026-07-01');
      okG(env, MIR, '2026-07-01'); // el residente no cuenta como cobertura de plantilla
      env.ok(ADM, 'limites.guardar', { userId: env.id(M2), anio: '2026', exento: true });
      const r = env.ok(ADM, 'periodos.autocompletar', { id: p.id, categorias: ['Medicina'] });
      verificar(env);
      assert.equal(r.creadas + r.totalSinCubrir, 14 - 1);
      assert.equal(r.totalSinCubrir, 0);
      const gs = env.filas('Guardias');
      assert.equal(gs.filter((g) => g.fecha === '2026-07-01' && g.userId !== env.id(MIR)).length, 1, 'el día ya cubierto no se duplica');
      assert.ok(!gs.some((g) => g.userId === env.id(M2) || g.userId === env.id(M5)), 'exentos fuera');
      assert.ok(!gs.some((g) => env.filas('Usuarios').find((u) => u.id === g.userId).categoria !== 'Medicina'));
      assert.ok(gs.filter((g) => g.id !== undefined).every((g) => g.creadoPor));
    });

    test('reparte la carga entre las personas (prioriza a quien lleva menos horas)', () => {
      const env = crear();
      const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-31' });
      env.ok(ADM, 'periodos.autocompletar', { id: p.id, categorias: ['Medicina'] });
      const horas = {};
      env.filas('Guardias').forEach((g) => { horas[g.userId] = (horas[g.userId] || 0) + horasEntre(g.inicio, g.fin); });
      assert.ok(Object.keys(horas).length >= 4, 'participa todo el personal disponible de la categoría');
      // la carga se reparte en proporción al máximo anual de cada persona (425, 600 con ampliación, 2.297 en AC)
      const usuarios = {};
      env.filas('Usuarios').forEach((u) => { usuarios[u.id] = u; });
      const ratio = Object.keys(horas).map((id) => horas[id] / (usuarios[id].tipoPersonal === 'ac' ? 2297 : usuarios[id].email === M1 ? 600 : 425));
      assert.ok(Math.max(...ratio) - Math.min(...ratio) <= 0.15, JSON.stringify(ratio));
    });

    test('se rechaza en un periodo publicado, con categoría inválida, o inexistente', () => {
      const env = crear();
      const p = env.ok(ADM, 'periodos.guardar', { nombre: 'Julio', desde: '2026-07-01', hasta: '2026-07-07' });
      esError(env.as(ADM, 'periodos.autocompletar', { id: p.id, categorias: ['Inventada'] }), 'DATOS');
      esError(env.as(ADM, 'periodos.autocompletar', { id: ID0 }), 'NO_ENCONTRADO');
      esError(env.as(ADM, 'periodos.autocompletar', {}), 'DATOS');
      env.ok(ADM, 'periodos.publicar', { id: p.id });
      esError(env.as(ADM, 'periodos.autocompletar', { id: p.id }), 'ESTADO');
      assert.equal(env.filas('Guardias').length, 0);
    });

    test('la semilla de demostración genera un cuadrante publicado y otro provisional que cumplen las reglas', () => {
      const env = crear({ conGuardias: true });
      verificar(env);
      const ps = env.ok(M1, 'config.datos', {}).periodos;
      assert.deepEqual(ps.map((p) => p.estado), ['publicado', 'borrador']);
      assert.ok(env.filas('Guardias').length > 50);
    });
  });
});

// ===================== Usuarios: centro y tipo de personal =====================

describe('usuarios: centro (EAP) y tipo de personal', () => {
  const alta = (extra) => Object.assign({ email: 'nuevo@demo.es', nombre: 'Nuevo', apellidos: 'Apellido', categoria: 'Medicina' }, extra || {});

  test('el centro debe estar en la lista CENTROS cuando está configurada', () => {
    const env = crear();
    esError(env.as(ADM, 'usuarios.crear', alta({ centro: 'Centro Inventado' })), 'DATOS');
    const u = env.ok(ADM, 'usuarios.crear', alta({ centro: N }));
    assert.equal(u.centro, N);
    const upd = (centro) => env.as(ADM, 'usuarios.actualizar', { id: u.id, email: u.email, nombre: 'Nuevo', categoria: 'Medicina', centro });
    esError(upd('Otro'), 'DATOS');
    assert.equal(upd(S).datos.centro, S);
    assert.equal(upd('').datos.centro, '', 'se puede dejar sin centro');
    esError(env.as(ADM, 'usuarios.crear', alta({ email: 'otro@demo.es', centro: 'a'.repeat(61) })), 'DATOS');
    esError(env.as(ADM, 'usuarios.crear', alta({ email: 'otro@demo.es', centro: {} })), 'DATOS');
    assert.equal(env.ok(ADM, 'config.datos', {}).centros.length, 2);
  });

  test('sin lista CENTROS configurada se acepta cualquier centro', () => {
    const env = crear();
    env.config('CENTROS', '');
    assert.equal(env.ok(ADM, 'usuarios.crear', alta({ centro: 'EAP cualquiera' })).centro, 'EAP cualquiera');
  });

  test('tipoPersonal: se valida, vale eap por defecto y se conserva al actualizar sin indicarlo', () => {
    const env = crear();
    for (const t of ['xx', 'EAP', 'medico', {}, 7]) {
      esError(env.as(ADM, 'usuarios.crear', alta({ tipoPersonal: t })), 'DATOS');
    }
    assert.equal(env.ok(ADM, 'usuarios.crear', alta()).tipoPersonal, 'eap');
    for (const [i, t] of ['eap', 'ac', 'residente', 'ninguno'].entries()) {
      assert.equal(env.ok(ADM, 'usuarios.crear', alta({ email: `t${i}@demo.es`, tipoPersonal: t })).tipoPersonal, t);
    }
    const u = env.usuarios[MIR];
    const r = env.ok(ADM, 'usuarios.actualizar', { id: u.id, email: u.email, nombre: u.nombre, apellidos: u.apellidos, categoria: 'Medicina' });
    assert.equal(r.tipoPersonal, 'residente');
    assert.equal(r.centro, N);
    esError(env.as(ADM, 'usuarios.actualizar', { id: u.id, email: u.email, nombre: u.nombre, categoria: 'Medicina', tipoPersonal: 'xx' }), 'DATOS');
    assert.equal(env.ok(ADM, 'usuarios.actualizar', { id: u.id, email: u.email, nombre: u.nombre, categoria: 'Medicina', tipoPersonal: 'eap' }).tipoPersonal, 'eap');
  });

  test('tipoPersonal solo admite los valores de la lista: ni claves heredadas del prototipo ni listas', () => {
    const env = crear();
    for (const t of ['toString', '__proto__', 'constructor', ['ac']]) esError(env.as(ADM, 'usuarios.crear', alta({ tipoPersonal: t })), 'DATOS');
    assert.equal(env.filas('Usuarios').some((u) => u.email === 'nuevo@demo.es'), false);
  });

  test('centro y tipoPersonal se devuelven en usuarios.listar, auth.yo y el inicio de sesión', () => {
    const env = crear();
    const lista = env.ok(ADM, 'usuarios.listar', {});
    const por = (email) => lista.find((u) => u.email === email);
    assert.deepEqual([por(M1).centro, por(M1).tipoPersonal], [N, 'eap']);
    assert.deepEqual([por(M2).centro, por(M2).tipoPersonal], [S, 'eap']);
    assert.deepEqual([por(M3).centro, por(M3).tipoPersonal], ['', 'ac']);
    assert.deepEqual([por(MIR).centro, por(MIR).tipoPersonal], [N, 'residente']);
    assert.deepEqual([por(SA).centro, por(SA).tipoPersonal], ['', 'ninguno']);
    const yo = env.ok(MIR, 'auth.yo', {});
    assert.deepEqual([yo.centro, yo.tipoPersonal], [N, 'residente']);
    assert.deepEqual(Object.keys(yo).sort(), ['apellidos', 'categoria', 'centro', 'colegiado', 'email', 'id', 'nombre', 'rol', 'tipoPersonal']);
    assert.equal(env.llamar('auth.login', { identificador: M3, password: env.pw }).datos.usuario.tipoPersonal, 'ac');
  });

  test('cambiar el tipo de personal afecta a las reglas de las nuevas guardias', () => {
    const env = crear();
    const u = env.usuarios[M2];
    assert.equal(actualizar(env, M2, { tipoPersonal: 'ninguno' }).ok, true);
    esError(crearG(env, M2, semana.mie), 'REGLAS');
    assert.equal(actualizar(env, M2, { tipoPersonal: 'ac' }).ok, true);
    assert.equal(crearG(env, M2, semana.mie).ok, true);
    assert.equal(env.ok(ADM, 'computo.resumen', { anio: 2026 }).personas.find((p) => p.id === u.id).limite, 2297);
  });

  test('un usuario sin rol de administración no puede crear ni editar el centro de otros', () => {
    const env = crear();
    esError(env.as(M1, 'usuarios.crear', alta({ centro: N })), 'PERMISO');
    esError(env.as(M1, 'usuarios.actualizar', { id: env.id(M2), email: M2, nombre: 'Marta', categoria: 'Medicina', centro: N }), 'PERMISO');
  });
});
