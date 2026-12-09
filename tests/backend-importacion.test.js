'use strict';
/** Importación masiva de cuadrantes: guardias.importar (simular / aplicar / sustituir). */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError } = require('./_helpers');

const SA = 'sa@demo.es', ADM = 'admin@demo.es';
const M1 = 'medico1@demo.es', M2 = 'medico2@demo.es', M3 = 'medico3@demo.es', M4 = 'medico4@demo.es', M5 = 'medico5@demo.es', M6 = 'medico6@demo.es';
const MIR = 'mir1@demo.es', ENF1 = 'enfermera1@demo.es';
const N = 'Centro de Salud Norte';
const ID0 = '00000000-0000-4000-8000-000000000000';

// Semana de prueba (el reloj de las pruebas empieza el lunes 1-jun-2026)
const D = { lun: '2026-06-08', mar: '2026-06-09', mie: '2026-06-10', jue: '2026-06-11', vie: '2026-06-12', sab: '2026-06-13', dom: '2026-06-14' };

function dia(fecha, n) {
  return new Date(Date.parse(fecha + 'T00:00:00Z') + n * 86400000).toISOString().substring(0, 10);
}

function fila(env, email, fecha, extra) {
  return Object.assign({ userId: env.id(email), fecha }, extra || {});
}

/** Llama a guardias.importar (respuesta cruda). */
function imp(env, filas, extra, modo, email) {
  return env.as(email || ADM, 'guardias.importar', Object.assign({ modo: modo || 'simular', filas }, extra || {}));
}

function impOk(env, filas, extra, modo, email) {
  const r = imp(env, filas, extra, modo, email);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.datos;
}

function persona(env, email, extra) {
  const u = env.ok(SA, 'usuarios.crear', Object.assign({ email, nombre: email.split('@')[0], apellidos: 'Prueba', categoria: 'Medicina',
    centro: N, tipoPersonal: 'eap' }, extra || {}));
  env.usuarios[email] = u;
  return u;
}

function auditorias(env, accion) {
  return env.filas('Auditoria').filter((a) => a.accion === accion);
}

const nGuardias = (env) => env.filas('Guardias').length;

// ===================== permisos =====================

describe('guardias.importar: permisos', () => {
  const env = crear();
  const filas = () => [fila(env, M1, D.mie)];

  test('un usuario normal recibe PERMISO y sin sesión NO_AUTENTICADO', () => {
    esError(imp(env, filas(), {}, 'simular', M1), 'PERMISO');
    esError(env.llamar('guardias.importar', { modo: 'simular', filas: filas() }), 'NO_AUTENTICADO');
    esError(env.llamar('guardias.importar', { modo: 'simular', filas: filas() }, 'token-falso'), 'NO_AUTENTICADO');
  });

  test('admin y sa pueden simular', () => {
    assert.equal(imp(env, filas(), {}, 'simular', ADM).ok, true);
    assert.equal(imp(env, filas(), {}, 'simular', SA).ok, true);
  });
});

// ===================== validación =====================

describe('guardias.importar: validación', () => {
  const env = crear();

  test('modo debe ser simular o aplicar', () => {
    for (const modo of [undefined, '', 'borrar', 'SIMULAR', 1, null]) {
      esError(env.as(ADM, 'guardias.importar', { modo, filas: [fila(env, M1, D.mie)] }), 'DATOS');
    }
  });

  test('filas debe ser un array no vacío', () => {
    for (const filas of [undefined, null, 'x', {}, 5, []]) {
      esError(env.as(ADM, 'guardias.importar', { modo: 'simular', filas }), 'DATOS');
    }
  });

  test('más de 3000 filas es DATOS; exactamente 3000 se acepta', () => {
    const f = { userId: ID0, fecha: D.mie };
    esError(imp(env, new Array(3001).fill(f)), 'DATOS');
    const r = impOk(env, new Array(3000).fill(f));
    assert.equal(r.resumen.total, 3000);
  });

  test('las filas mal formadas se informan por fila, sin fallar la petición', () => {
    const filas = [
      null,                                               // 0
      [fila(env, M1, D.mie)],                             // 1 (array)
      'texto',                                            // 2
      { userId: 'no-es-uuid', fecha: D.mie },             // 3
      { fecha: D.mie },                                   // 4 sin userId
      fila(env, M1, '2027-02-30'),                        // 5
      fila(env, M1, undefined),                           // 6
      fila(env, M1, D.mie, { tipoId: 'no-uuid' }),        // 7
      fila(env, M1, D.mie, { notas: 'x'.repeat(501) }),   // 8
      fila(env, M1, D.mie, { tipoId: ID0 }),              // 9 tipo inexistente
      fila(env, M1, D.mie)                                // 10 válida
    ];
    const r = impOk(env, filas);
    assert.equal(r.resumen.total, 11);
    assert.equal(r.resumen.errores, 10);
    assert.equal(r.resumen.nuevas, 1);
    for (let i = 0; i < 10; i++) {
      assert.equal(r.filas[i].estado, 'error', 'fila ' + i);
      assert.ok(r.filas[i].errores.length >= 1, 'fila ' + i);
      assert.equal(r.filas[i].indice, i);
    }
    assert.equal(r.filas[10].estado, 'nueva');
    assert.match(r.filas[8].errores.join(' '), /notas/);
  });

  test('notas de exactamente 500 caracteres son válidas', () => {
    const r = impOk(env, [fila(env, M1, D.mie, { notas: 'x'.repeat(500) })]);
    assert.equal(r.filas[0].estado, 'nueva');
  });
});

// ===================== tamaño del cuerpo =====================

describe('guardias.importar: tamaño del cuerpo', () => {
  const env = crear();

  test('~2500 filas (cuerpo > 20 KB) se aceptan en guardias.importar', () => {
    const ids = [M1, M2, M3, M4, M6].map((e) => env.id(e));
    const filas = [];
    for (let i = 0; i < 2500; i++) filas.push({ userId: ids[i % ids.length], fecha: dia('2026-06-08', i) });
    const cuerpo = JSON.stringify({ accion: 'guardias.importar', token: env.tok(ADM), datos: { modo: 'simular', filas } });
    assert.ok(cuerpo.length > 20000 && cuerpo.length < 400000, 'longitud ' + cuerpo.length);
    const r = env.bruto(cuerpo);
    assert.equal(r.ok, true, JSON.stringify(r).substring(0, 300));
    assert.equal(r.datos.resumen.total, 2500);
  });

  test('cualquier otra acción con cuerpo > 20 KB es PETICION', () => {
    const relleno = 'x'.repeat(21000);
    esError(env.as(ADM, 'guardias.listar', { desde: D.lun, hasta: D.dom, relleno }), 'PETICION');
    esError(env.as(ADM, 'guardias.crear', { userId: env.id(M1), fecha: D.mie, notas: relleno }), 'PETICION');
    esError(env.llamar('config.publica', { relleno }), 'PETICION');
  });

  test('cuerpos > 400000 caracteres se rechazan incluso en guardias.importar', () => {
    esError(env.as(ADM, 'guardias.importar', { modo: 'simular', filas: [fila(env, M1, D.mie)], relleno: 'x'.repeat(400001) }), 'PETICION');
  });
});

// ===================== simular =====================

describe('guardias.importar: simular', () => {
  const env = crear();

  test('no escribe nada y devuelve resumen, filas y eliminar', () => {
    env.guardia(M2, D.jue);
    const antes = JSON.stringify(env.filas('Guardias'));
    const auditoriaAntes = env.filas('Auditoria').length;
    const r = impOk(env, [fila(env, M1, D.mie), fila(env, M2, D.vie), fila(env, M5, D.mie)], { sustituir: { desde: D.lun, hasta: D.dom, categorias: ['Medicina'] } });
    assert.deepEqual(r.resumen, { total: 3, nuevas: 2, autorizadas: 0, existentes: 0, avisos: 0, errores: 1, eliminar: 1, aplicado: false });
    assert.equal(r.filas.length, 3);
    for (const f of r.filas) {
      for (const k of ['indice', 'estado', 'errores', 'avisos', 'tipo', 'inicio', 'fin']) assert.ok(k in f, k);
    }
    assert.equal(r.filas[0].estado, 'nueva');
    assert.equal(r.filas[0].tipo, 'Laborable 17 h');
    assert.equal(r.filas[0].inicio, '2026-06-10T15:00');
    assert.equal(r.filas[0].fin, '2026-06-11T08:00');
    assert.equal(r.eliminar.length, 1);
    assert.equal(r.eliminar[0].fecha, D.jue);
    assert.equal(r.eliminar[0].cambioPendiente, false);
    assert.equal(r.eliminar[0].incidencia, false);
    assert.equal(JSON.stringify(env.filas('Guardias')), antes);
    assert.equal(auditorias(env, 'guardias_importadas').length, 0);
    assert.equal(env.filas('Auditoria').length, auditoriaAntes);
  });
});

// ===================== tipo según el día =====================

describe('guardias.importar: tipo de guardia', () => {
  const env = crear();

  test('sin tipoId se deduce de la fecha', () => {
    assert.ok(env.esFestivo('2026-10-12'));
    const r = impOk(env, [
      fila(env, M1, D.mie),
      fila(env, M2, D.sab),
      fila(env, M3, D.dom),
      fila(env, M4, '2026-10-12')
    ]);
    assert.equal(r.resumen.nuevas, 4);
    assert.deepEqual([r.filas[0].tipo, r.filas[0].inicio, r.filas[0].fin], ['Laborable 17 h', '2026-06-10T15:00', '2026-06-11T08:00']);
    assert.deepEqual([r.filas[1].tipo, r.filas[1].inicio, r.filas[1].fin], ['Festivo 24 h', '2026-06-13T08:00', '2026-06-14T08:00']);
    assert.deepEqual([r.filas[2].tipo, r.filas[2].inicio, r.filas[2].fin], ['Festivo 24 h', '2026-06-14T08:00', '2026-06-15T08:00']);
    assert.deepEqual([r.filas[3].tipo, r.filas[3].inicio], ['Festivo 24 h', '2026-10-12T08:00']);
  });

  test('un tipoId que no corresponde al día es un error de reglas de la fila', () => {
    const r = impOk(env, [
      fila(env, M1, D.sab, { tipoId: env.tipo('Laborable 17 h').id }),
      fila(env, M2, D.mie, { tipoId: env.tipo('Festivo 24 h').id }),
      fila(env, M3, D.mie, { tipoId: env.tipo('Laborable 17 h').id })
    ]);
    assert.equal(r.filas[0].estado, 'error');
    assert.match(r.filas[0].errores.join(' '), /sábado, domingo o festivo/);
    assert.equal(r.filas[1].estado, 'error');
    assert.match(r.filas[1].errores.join(' '), /laborable/);
    assert.equal(r.filas[2].estado, 'nueva');
  });
});

// ===================== reglas por fila =====================

describe('guardias.importar: reglamento aplicado a cada fila', () => {
  test('persona desconocida o desactivada', () => {
    const env = crear();
    env.ok(ADM, 'usuarios.actualizar', Object.assign({}, env.filas('Usuarios').find((x) => x.email === M6), { activo: false,
      id: env.id(M6) }));
    const r = impOk(env, [{ userId: ID0, fecha: D.mie }, fila(env, M6, D.mie)]);
    assert.equal(r.filas[0].estado, 'error');
    assert.match(r.filas[0].errores.join(' '), /no existe o está desactivada/);
    assert.equal(r.filas[1].estado, 'error');
    assert.match(r.filas[1].errores.join(' '), /no existe o está desactivada/);
  });

  test('persona exenta (Cap. VIII)', () => {
    const env = crear();
    const r = impOk(env, [fila(env, M5, D.mie)]);
    assert.equal(r.filas[0].estado, 'error');
    assert.match(r.filas[0].errores.join(' '), /exención/);
  });

  test('personal que no hace guardias («ninguno»)', () => {
    const env = crear();
    persona(env, 'nada@demo.es', { tipoPersonal: 'ninguno' });
    const r = impOk(env, [fila(env, 'nada@demo.es', D.mie)]);
    assert.equal(r.filas[0].estado, 'error');
    assert.match(r.filas[0].errores.join(' '), /no realiza guardias/);
  });

  test('descanso < 24 h entre dos filas del mismo archivo: falla la posterior (aunque vaya primero en el array)', () => {
    const env = crear();
    // Viernes laborable termina el sábado a las 08:00; la guardia de 24 h del sábado empieza a las 08:00
    const r = impOk(env, [fila(env, M2, D.sab), fila(env, M2, D.vie)]);
    assert.equal(r.filas[0].estado, 'error');
    assert.match(r.filas[0].errores.join(' '), /descanso obligatorio de 24 h/);
    assert.equal(r.filas[1].estado, 'nueva');
    assert.equal(r.resumen.nuevas, 1);
    assert.equal(r.resumen.errores, 1);
  });

  test('solapamiento con una guardia existente', () => {
    const env = crear();
    env.guardia(M2, D.mie);
    const t = env.ok(SA, 'tipos.guardar', { nombre: 'Tarde libre', horaInicio: '16:00', duracionHoras: 8 });
    const r = impOk(env, [fila(env, M2, D.mie, { tipoId: t.id })]);
    assert.equal(r.filas[0].estado, 'error');
    assert.match(r.filas[0].errores.join(' '), /se solapa/);
  });

  test('residente: válido si hay personal de plantilla de su categoría en el archivo, aunque vaya antes', () => {
    const env = crear();
    const r = impOk(env, [fila(env, MIR, D.mie), fila(env, M1, D.mie)]);
    assert.equal(r.filas[0].estado, 'nueva');
    assert.equal(r.filas[1].estado, 'nueva');
    assert.equal(r.resumen.nuevas, 2);
  });

  test('residente solo, o con plantilla de otra categoría, es error', () => {
    const env = crear();
    const r = impOk(env, [fila(env, MIR, D.mie), fila(env, ENF1, D.mie), fila(env, MIR, D.jue)]);
    assert.equal(r.filas[0].estado, 'error');
    assert.match(r.filas[0].errores.join(' '), /residente/i);
    assert.equal(r.filas[1].estado, 'nueva');
    assert.equal(r.filas[2].estado, 'error');
  });

  test('residente válido con una guardia de plantilla ya existente', () => {
    const env = crear();
    env.guardia(M1, D.mie);
    const r = impOk(env, [fila(env, MIR, D.mie)]);
    assert.equal(r.filas[0].estado, 'nueva');
  });

  test('misma persona y día dos veces en el archivo: la segunda es error', () => {
    const env = crear();
    const r = impOk(env, [fila(env, M1, D.mie), fila(env, M1, D.mie)]);
    assert.equal(r.filas[0].estado, 'nueva');
    assert.equal(r.filas[1].estado, 'error');
    assert.match(r.filas[1].errores.join(' '), /repetida/);
  });

  test('máximo anual superado a lo largo de varias filas', () => {
    const env = crear();
    const filas = [];
    for (let i = 0; i < 30; i++) filas.push(fila(env, M2, dia('2026-07-01', 2 * i)));
    const r = impOk(env, filas);
    const nuevas = r.filas.filter((f) => f.estado === 'nueva');
    const errores = r.filas.filter((f) => f.estado === 'error');
    assert.ok(nuevas.length > 0 && errores.length > 0);
    const horas = (f) => (Date.parse(f.fin + ':00Z') - Date.parse(f.inicio + ':00Z')) / 3600000;
    const total = nuevas.reduce((s, f) => s + horas(f), 0);
    assert.ok(total <= 425, 'total ' + total);
    for (const e of errores) assert.match(e.errores.join(' '), /máximo anual de 425 h/);
    // Las filas que fallan son las últimas por fecha
    assert.ok(Math.min(...errores.map((e) => e.indice)) > Math.max(...nuevas.map((n) => n.indice)));
    assert.ok(total + horas(errores[0]) > 425);
  });

  test('el límite anual cuenta las guardias ya existentes', () => {
    const env = crear();
    const filas = [];
    for (let i = 0; i < 20; i++) env.guardia(M2, dia('2026-07-01', 2 * i));
    for (let i = 20; i < 30; i++) filas.push(fila(env, M2, dia('2026-07-01', 2 * i)));
    const r = impOk(env, filas);
    assert.ok(r.resumen.errores > 0);
    assert.ok(r.filas.some((f) => /máximo anual/.test(f.errores.join(' '))));
  });
});

// ===================== orden por fecha =====================

describe('guardias.importar: orden de evaluación', () => {
  test('las filas se evalúan por fecha, no por posición en el array', () => {
    const env = crear();
    const a = impOk(env, [fila(env, M2, D.vie), fila(env, M2, D.sab)]);
    const b = impOk(env, [fila(env, M2, D.sab), fila(env, M2, D.vie)]);
    // En ambos casos la guardia del viernes se acepta y la del sábado falla por descanso
    assert.deepEqual(a.filas.map((f) => f.estado), ['nueva', 'error']);
    assert.deepEqual(b.filas.map((f) => f.estado), ['error', 'nueva']);
  });
});

// ===================== idempotencia =====================

describe('guardias.importar: idempotencia', () => {
  test('importar dos veces el mismo archivo no duplica nada', () => {
    const env = crear();
    const filas = [fila(env, M1, D.mie), fila(env, M2, D.jue), fila(env, M3, D.sab)];
    const r1 = impOk(env, filas, {}, 'aplicar');
    assert.equal(r1.resumen.nuevas, 3);
    assert.equal(r1.resumen.aplicado, true);
    assert.equal(nGuardias(env), 3);
    const ids = env.filas('Guardias').map((g) => g.id).sort();

    const r2 = impOk(env, filas, {}, 'aplicar');
    assert.deepEqual(r2.filas.map((f) => f.estado), ['existe', 'existe', 'existe']);
    assert.equal(r2.resumen.existentes, 3);
    assert.equal(r2.resumen.nuevas, 0);
    assert.equal(r2.resumen.errores, 0);
    assert.equal(nGuardias(env), 3);
    assert.deepEqual(env.filas('Guardias').map((g) => g.id).sort(), ids);
  });
});

// ===================== sustituir =====================

describe('guardias.importar: sustituir', () => {
  function escenario() {
    const env = crear();
    env.g = {
      m1: env.guardia(M1, D.mie),     // idéntica a una fila del archivo
      m2: env.guardia(M2, D.jue),     // Medicina, en rango, no está en el archivo: se elimina
      enf: env.guardia(ENF1, D.mie),  // otra categoría: se conserva
      fuera: env.guardia(M3, '2026-07-20'), // fuera de rango: se conserva
      pre: env.guardia(M4, dia(D.lun, -1)) // un día antes del rango: se conserva
    };
    env.sust = { desde: D.lun, hasta: D.dom, categorias: ['Medicina'] };
    return env;
  }

  test('simular lista lo que se eliminaría', () => {
    const env = escenario();
    const r = impOk(env, [fila(env, M1, D.mie), fila(env, M4, D.vie)], { sustituir: env.sust });
    assert.equal(r.resumen.eliminar, 1);
    assert.equal(r.eliminar.length, 1);
    assert.equal(r.eliminar[0].id, env.g.m2.id);
    assert.equal(r.eliminar[0].categoria, 'Medicina');
    assert.equal(r.eliminar[0].fecha, D.jue);
    assert.equal(r.filas[0].estado, 'existe');
    assert.equal(r.filas[1].estado, 'nueva');
    assert.equal(nGuardias(env), 5);
  });

  test('aplicar elimina solo lo sustituido y conserva el resto', () => {
    const env = escenario();
    const r = impOk(env, [fila(env, M1, D.mie), fila(env, M4, D.vie)], { sustituir: env.sust }, 'aplicar');
    assert.equal(r.resumen.eliminar, 1);
    assert.equal(r.resumen.aplicado, true);
    const ids = env.filas('Guardias').map((g) => g.id);
    assert.ok(!ids.includes(env.g.m2.id), 'la sustituida se elimina');
    for (const k of ['m1', 'enf', 'fuera', 'pre']) assert.ok(ids.includes(env.g[k].id), k + ' se conserva');
    assert.equal(ids.length, 5); // 5 - 1 eliminada + 1 nueva
    assert.ok(env.filas('Guardias').some((g) => g.userId === env.id(M4) && g.fecha === D.vie));
    const aud = auditorias(env, 'guardias_importadas');
    assert.equal(aud.length, 1);
    assert.equal(JSON.parse(aud[0].detalle).eliminadas, 1);
  });

  test('un archivo que repite todo lo existente no elimina nada', () => {
    const env = escenario();
    const r = impOk(env, [fila(env, M1, D.mie), fila(env, M2, D.jue)], { sustituir: env.sust }, 'aplicar');
    assert.equal(r.resumen.eliminar, 0);
    assert.equal(r.resumen.existentes, 2);
    assert.equal(nGuardias(env), 5);
  });

  test('sustituir con varias categorías', () => {
    const env = escenario();
    const r = impOk(env, [fila(env, M4, D.vie)], { sustituir: { desde: D.lun, hasta: D.dom, categorias: ['Medicina', 'Enfermería'] } });
    assert.deepEqual(r.eliminar.map((e) => e.id).sort(), [env.g.m1.id, env.g.m2.id, env.g.enf.id].sort());
  });

  test('un cambio de la fila misma persona/día tras sustituir se evalúa sin la guardia sustituida', () => {
    const env = escenario();
    // M2 tiene la del jueves; el archivo la mueve al viernes: el descanso/solape no debe contar la eliminada
    const r = impOk(env, [fila(env, M2, D.vie)], { sustituir: env.sust });
    assert.equal(r.filas[0].estado, 'nueva');
    assert.ok(r.eliminar.some((e) => e.id === env.g.m2.id));
  });

  test('opciones de sustitución no válidas son DATOS', () => {
    const env = escenario();
    const f = [fila(env, M1, D.mie)];
    const malas = [
      { desde: '2026-02-30', hasta: D.dom, categorias: ['Medicina'] },
      { desde: D.lun, hasta: '2026-13-01', categorias: ['Medicina'] },
      { desde: D.dom, hasta: D.lun, categorias: ['Medicina'] },
      { desde: D.lun, hasta: D.dom, categorias: [] },
      { desde: D.lun, hasta: D.dom },
      { desde: D.lun, hasta: D.dom, categorias: ['Astronauta'] },
      { desde: D.lun, hasta: D.dom, categorias: [5] },
      { desde: '2026-01-01', hasta: '2027-12-31', categorias: ['Medicina'] },
      'texto',
      ['x']
    ];
    for (const s of malas) {
      esError(imp(env, f, { sustituir: s }), 'DATOS');
      esError(imp(env, f, { sustituir: s }, 'aplicar'), 'DATOS');
    }
    assert.equal(nGuardias(env), 5);
  });

  test('eliminar una guardia con permuta pendiente anula la permuta; una incidencia abierta pasa a anulada', () => {
    const env = crear();
    env.permitirCesiones();
    const g1 = env.guardia(M1, D.mie);
    const g3 = env.guardia(M3, D.jue);
    const g2 = env.guardia(M2, D.vie);
    const c = env.ok(M1, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: g1.id, destinatarioId: env.id(M2) });
    const inc = env.ok(M3, 'incidencias.crear', { guardiaId: g3.id, causa: 'it' });

    const sim = impOk(env, [fila(env, M4, D.lun)], { sustituir: { desde: D.lun, hasta: D.dom, categorias: ['Medicina'] } });
    const porId = Object.fromEntries(sim.eliminar.map((e) => [e.id, e]));
    assert.equal(porId[g1.id].cambioPendiente, true);
    assert.equal(porId[g3.id].incidencia, true);
    assert.equal(porId[g2.id].cambioPendiente, false);
    assert.equal(env.cambioFila(c.id).estado, 'pendiente_companero', 'simular no anula nada');

    impOk(env, [fila(env, M4, D.lun)], { sustituir: { desde: D.lun, hasta: D.dom, categorias: ['Medicina'] } }, 'aplicar');
    assert.equal(env.cambioFila(c.id).estado, 'anulado');
    assert.equal(env.filas('Incidencias').find((i) => i.id === inc.id).estado, 'anulada');
    assert.equal(nGuardias(env), 1);
  });
});

// ===================== coincidencia / autorización =====================

describe('guardias.importar: coincidencia en el mismo EAP y categoría', () => {
  function escenario() {
    const env = crear();
    persona(env, 'medico7@demo.es'); // Medicina, EAP, Norte, igual que medico1
    env.guardia(M1, D.mie);
    return env;
  }

  test('sin autorización es «aviso» y no se inserta al aplicar', () => {
    const env = escenario();
    const filas = [fila(env, 'medico7@demo.es', D.mie)];
    const s = impOk(env, filas);
    assert.equal(s.filas[0].estado, 'aviso');
    assert.match(s.filas[0].avisos.join(' '), /Coincide/);
    assert.equal(s.resumen.avisos, 1);
    const a = impOk(env, filas, {}, 'aplicar');
    assert.equal(a.filas[0].estado, 'aviso');
    assert.equal(nGuardias(env), 1);
  });

  test('con autorizarExcepcion y motivo se inserta como «autorizada» con la excepción registrada', () => {
    const env = escenario();
    const filas = [fila(env, 'medico7@demo.es', D.mie)];
    const a = impOk(env, filas, { autorizarExcepcion: true, motivoExcepcion: 'Conformidad del Jefe de Zona' }, 'aplicar');
    assert.equal(a.filas[0].estado, 'autorizada');
    assert.equal(a.resumen.autorizadas, 1);
    assert.equal(a.resumen.nuevas, 0);
    assert.equal(nGuardias(env), 2);
    const g = env.filas('Guardias').find((x) => x.userId === env.id('medico7@demo.es'));
    assert.equal(g.excepcion, 'Conformidad del Jefe de Zona');
    assert.equal(JSON.parse(auditorias(env, 'guardias_importadas')[0].detalle).autorizadas, 1);
  });

  test('autorizarExcepcion sin motivo al aplicar es DATOS (simular no lo exige)', () => {
    const env = escenario();
    const filas = [fila(env, 'medico7@demo.es', D.mie)];
    esError(imp(env, filas, { autorizarExcepcion: true }, 'aplicar'), 'DATOS');
    esError(imp(env, filas, { autorizarExcepcion: true, motivoExcepcion: '   ' }, 'aplicar'), 'DATOS');
    esError(imp(env, filas, { autorizarExcepcion: true, motivoExcepcion: 'x'.repeat(201) }, 'aplicar'), 'DATOS');
    assert.equal(nGuardias(env), 1);
    const s = impOk(env, filas, { autorizarExcepcion: true });
    assert.equal(s.filas[0].estado, 'autorizada');
    assert.equal(nGuardias(env), 1);
  });

  test('la autorización no salta los errores', () => {
    const env = escenario();
    const r = impOk(env, [fila(env, M5, D.mie)], { autorizarExcepcion: true, motivoExcepcion: 'x' }, 'aplicar');
    assert.equal(r.filas[0].estado, 'error');
    assert.equal(nGuardias(env), 1);
  });

  test('la coincidencia también se detecta entre dos filas del mismo archivo', () => {
    const env = crear();
    persona(env, 'medico7@demo.es');
    const r = impOk(env, [fila(env, M1, D.mie), fila(env, 'medico7@demo.es', D.mie)]);
    assert.deepEqual(r.filas.map((f) => f.estado), ['nueva', 'aviso']);
  });
});

// ===================== aplicar =====================

describe('guardias.importar: aplicar', () => {
  test('inserta las filas válidas, visibles en guardias.listar, con auditoría', () => {
    const env = crear();
    const filas = [fila(env, M1, D.mie, { notas: 'Cuadrante junio' }), fila(env, M2, D.sab), fila(env, M5, D.mie), fila(env, M3, '2026-02-30')];
    const r = impOk(env, filas, { origen: 'cuadrante-junio.pdf' }, 'aplicar');
    assert.deepEqual(r.resumen, { total: 4, nuevas: 2, autorizadas: 0, existentes: 0, avisos: 0, errores: 2, eliminar: 0, aplicado: true });
    assert.equal(nGuardias(env), 2);

    const lista = env.ok(ADM, 'guardias.listar', { desde: D.lun, hasta: D.dom });
    assert.equal(lista.length, 2);
    const g1 = lista.find((g) => g.userId === env.id(M1));
    const g2 = lista.find((g) => g.userId === env.id(M2));
    assert.equal(g1.inicio, '2026-06-10T15:00');
    assert.equal(g1.fin, '2026-06-11T08:00');
    assert.equal(g2.inicio, '2026-06-13T08:00');
    assert.equal(g2.fin, '2026-06-14T08:00');

    const fila1 = env.filas('Guardias').find((g) => g.userId === env.id(M1));
    assert.equal(fila1.notas, 'Cuadrante junio');
    assert.equal(fila1.creadoPor, env.id(ADM));
    assert.ok(fila1.id && fila1.creado && fila1.actualizado);
    assert.equal(fila1.excepcion, '');

    const aud = auditorias(env, 'guardias_importadas');
    assert.equal(aud.length, 1);
    assert.equal(aud[0].userId, env.id(ADM));
    const det = JSON.parse(aud[0].detalle);
    assert.equal(det.origen, 'cuadrante-junio.pdf');
    assert.equal(det.creadas, 2);
    assert.equal(det.eliminadas, 0);
    assert.equal(det.omitidas, 2);
  });

  test('las guardias de un archivo grande se escriben todas y los ids son únicos', () => {
    const env = crear();
    const ids = [M1, M2, M3, M4, M6].map((e) => env.id(e));
    const filas = [];
    for (let i = 0; i < 60; i++) filas.push({ userId: ids[i % 5], fecha: dia('2026-06-08', i) });
    const r = impOk(env, filas, {}, 'aplicar');
    assert.equal(r.resumen.nuevas + r.resumen.avisos + r.resumen.errores, 60);
    assert.equal(nGuardias(env), r.resumen.nuevas);
    assert.equal(new Set(env.filas('Guardias').map((g) => g.id)).size, r.resumen.nuevas);
  });

  test('las notas que empiezan por = o + no crean fórmulas en la hoja', () => {
    const env = crear();
    assert.equal(env.libro.formulas.length, 0);
    impOk(env, [fila(env, M1, D.mie, { notas: '=HYPERLINK("http://x","y")' }), fila(env, M2, D.jue, { notas: '+1+1' }),
      fila(env, M3, D.vie, { notas: '@SUM(A1)' }), fila(env, M4, D.sab, { notas: '-2+3' })], {}, 'aplicar');
    assert.equal(nGuardias(env), 4);
    assert.deepEqual(env.libro.formulas, []);
    assert.ok(env.filas('Guardias').find((g) => g.userId === env.id(M1)).notas.includes('HYPERLINK'));
  });

  test('el administrador (no solo sa) puede aplicar', () => {
    const env = crear();
    impOk(env, [fila(env, M1, D.mie)], {}, 'aplicar', ADM);
    impOk(env, [fila(env, M2, D.mie)], {}, 'aplicar', SA);
    assert.equal(nGuardias(env), 2);
  });
});

// ===================== notificaciones =====================

describe('guardias.importar: notificar', () => {
  const asunto = (m) => /Tus guardias se han actualizado/.test(m.subject);

  test('notificar:true envía UN correo con copia oculta a cada afectada una sola vez', () => {
    const env = crear();
    const g3 = env.guardia(M3, D.jue); // se elimina: M3 también es afectada
    env.correos.length = 0;
    impOk(env, [fila(env, M1, D.mie), fila(env, M1, D.vie), fila(env, M2, D.mie)],
      { notificar: true, sustituir: { desde: D.lun, hasta: D.dom, categorias: ['Medicina'] } }, 'aplicar');
    assert.ok(!env.filas('Guardias').some((g) => g.id === g3.id));
    const m = env.correos.filter(asunto);
    assert.equal(m.length, 1);
    assert.equal(env.correos.length, 1);
    const bcc = m[0].bcc.split(',').sort();
    assert.deepEqual(bcc, [M1, M2, M3].sort());
    assert.equal(new Set(bcc).size, bcc.length);
  });

  test('sin notificar (o false) no se envía ningún correo', () => {
    const env = crear();
    env.correos.length = 0;
    impOk(env, [fila(env, M1, D.mie)], {}, 'aplicar');
    impOk(env, [fila(env, M2, D.mie)], { notificar: false }, 'aplicar');
    impOk(env, [fila(env, M3, D.mie)], { notificar: 'true' }, 'aplicar');
    assert.equal(env.correos.length, 0);
  });

  test('en simular no se envía correo aunque notificar sea true', () => {
    const env = crear();
    env.correos.length = 0;
    impOk(env, [fila(env, M1, D.mie)], { notificar: true });
    assert.equal(env.correos.length, 0);
  });

  test('si no cambia nada (todo «existe») no se envía correo', () => {
    const env = crear();
    impOk(env, [fila(env, M1, D.mie)], {}, 'aplicar');
    env.correos.length = 0;
    impOk(env, [fila(env, M1, D.mie)], { notificar: true }, 'aplicar');
    assert.equal(env.correos.length, 0);
  });
});
