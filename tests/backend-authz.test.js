'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError } = require('./_helpers');

describe('autorización: matriz de permisos', () => {
  const env = crear();
  const rutas = env.contexto.rutas_();
  const por = (nivel) => Object.keys(rutas).filter((k) => rutas[k].acceso === nivel);

  test('la clasificación de rutas es la esperada', () => {
    assert.deepEqual(por('publico').sort(), ['auth.login', 'auth.restablecer', 'auth.solicitarRecuperacion', 'config.publica']);
    assert.deepEqual(por('sa').sort(), ['auditoria.listar', 'tipos.eliminar', 'tipos.guardar']);
    assert.deepEqual(por('admin').sort(), ['cambios.resolver', 'festivos.eliminar', 'festivos.guardar', 'festivos.nacionales',
      'guardias.actualizar', 'guardias.candidatos', 'guardias.crear', 'guardias.eliminar', 'guardias.importar', 'incidencias.resolver',
      'limites.guardar', 'limites.listar', 'periodos.autocompletar', 'periodos.eliminar', 'periodos.guardar', 'periodos.publicar',
      'usuarios.actualizar', 'usuarios.crear', 'usuarios.listar', 'usuarios.reenviarInvitacion']);
  });

  test('acciones de admin y sa rechazadas con PERMISO para un usuario', () => {
    for (const a of [...por('admin'), ...por('sa')]) {
      esError(env.as('medico1@demo.es', a, {}), 'PERMISO');
      esError(env.as('enfermera1@demo.es', a, {}), 'PERMISO');
    }
  });

  test('acciones de sa rechazadas con PERMISO para un admin', () => {
    for (const a of por('sa')) esError(env.as('admin@demo.es', a, {}), 'PERMISO');
  });

  test('un admin sí pasa la comprobación de permisos de sus acciones (no devuelve PERMISO)', () => {
    for (const a of por('admin')) {
      const r = env.as('admin@demo.es', a, {});
      if (!r.ok) assert.notEqual(r.error.codigo, 'PERMISO', a);
    }
  });

  test('sa puede usar las acciones de sa', () => {
    assert.equal(env.as('sa@demo.es', 'auditoria.listar', {}).ok, true);
  });

  test('sin autenticar: NO_AUTENTICADO en toda ruta no pública', () => {
    for (const a of [...por('usuario'), ...por('admin'), ...por('sa')]) {
      esError(env.llamar(a, {}), 'NO_AUTENTICADO');
      esError(env.llamar(a, {}, 'a'.repeat(64)), 'NO_AUTENTICADO');
      esError(env.llamar(a, {}, 'zz'), 'NO_AUTENTICADO');
    }
  });

  test('la comprobación de autenticación va antes que la validación de datos', () => {
    esError(env.llamar('guardias.crear', { cualquier: 'cosa' }), 'NO_AUTENTICADO');
  });

  test('config.publica es accesible sin token', () => {
    const r = env.llamar('config.publica', {});
    assert.equal(r.ok, true);
    assert.deepEqual(Object.keys(r.datos).sort(), ['nombreCentro', 'version']);
  });

  test('un usuario desactivado pierde el acceso inmediatamente', () => {
    const e = crear();
    e.ok('admin@demo.es', 'usuarios.actualizar', { id: e.id('medico1@demo.es'), email: 'medico1@demo.es', nombre: 'Luis', categoria: 'Medicina', activo: false });
    esError(e.as('medico1@demo.es', 'auth.yo', {}), 'NO_AUTENTICADO');
  });
});

describe('exposición de datos', () => {
  const env = crear();
  const R = { desde: '2026-06-01', hasta: '2026-07-31' };
  const g1 = env.guardia('medico1@demo.es', '2026-06-10');
  const g2 = env.guardia('medico2@demo.es', '2026-06-12');
  const g3 = env.guardia('enfermera1@demo.es', '2026-06-11');

  test('guardias.listar de un usuario solo devuelve las propias, ignorando filtros userId/categoria', () => {
    const base = env.ok('medico1@demo.es', 'guardias.listar', R);
    assert.deepEqual(base.map((g) => g.id), [g1.id]);
    for (const extra of [{ userId: env.id('medico2@demo.es') }, { categoria: 'Enfermería' }, { userId: env.id('enfermera1@demo.es'), categoria: 'Enfermería' }]) {
      const r = env.ok('medico1@demo.es', 'guardias.listar', Object.assign({}, R, extra));
      assert.deepEqual(r.map((g) => g.id), [g1.id], JSON.stringify(extra));
    }
  });

  test('un admin sí puede filtrar por persona y categoría', () => {
    assert.equal(env.ok('admin@demo.es', 'guardias.listar', R).length, 3);
    assert.deepEqual(env.ok('admin@demo.es', 'guardias.listar', Object.assign({ userId: env.id('medico2@demo.es') }, R)).map((g) => g.id), [g2.id]);
    assert.deepEqual(env.ok('admin@demo.es', 'guardias.listar', Object.assign({ categoria: 'Enfermería' }, R)).map((g) => g.id), [g3.id]);
  });

  test('guardias.listar no devuelve email, colegiado ni hash', () => {
    const txt = JSON.stringify(env.ok('admin@demo.es', 'guardias.listar', R));
    assert.ok(!/@demo\.es|280811111|pass/i.test(txt));
  });

  test('companeros.listar: solo misma categoría, activos, con las claves id/nombre/categoria', () => {
    const r = env.ok('medico1@demo.es', 'companeros.listar', {});
    const ids = r.map((c) => c.id).sort();
    const esperados = [...env.filas('Usuarios')].filter((u) => u.activo === '1' && u.categoria === 'Medicina' && u.email !== 'medico1@demo.es').map((u) => u.id).sort();
    assert.deepEqual(ids, esperados);
    for (const e of ['medico2@demo.es', 'medico3@demo.es', 'medico4@demo.es', 'medico5@demo.es', 'medico6@demo.es', 'mir1@demo.es', 'sa@demo.es']) {
      assert.ok(ids.includes(env.id(e)), e);
    }
    for (const c of r) {
      assert.deepEqual(Object.keys(c).sort(), ['categoria', 'id', 'nombre']);
      assert.equal(c.categoria, 'Medicina');
    }
    assert.ok(!/@|28081|pass/i.test(JSON.stringify(r)));
    assert.ok(!r.some((c) => c.id === env.id('medico1@demo.es')), 'no se incluye a sí mismo');
  });

  test('companeros.listar excluye desactivados', () => {
    const e = crear();
    e.ok('admin@demo.es', 'usuarios.actualizar', { id: e.id('medico3@demo.es'), email: 'medico3@demo.es', nombre: 'Jorge', categoria: 'Medicina', activo: false });
    const ids = e.ok('medico1@demo.es', 'companeros.listar', {}).map((c) => c.id);
    assert.ok(!ids.includes(e.id('medico3@demo.es')));
  });

  test('companeros.guardias: rechaza otra categoría, uno mismo, inactivos e ids inválidos', () => {
    esError(env.as('medico1@demo.es', 'companeros.guardias', { userId: env.id('enfermera1@demo.es') }), 'PERMISO');
    esError(env.as('medico1@demo.es', 'companeros.guardias', { userId: env.id('medico1@demo.es') }), 'PERMISO');
    esError(env.as('medico1@demo.es', 'companeros.guardias', { userId: '00000000-0000-4000-8000-000000000000' }), 'PERMISO');
    esError(env.as('medico1@demo.es', 'companeros.guardias', { userId: 'x' }), 'DATOS');
    esError(env.as('medico1@demo.es', 'companeros.guardias', {}), 'DATOS');
    const e = crear();
    e.ok('admin@demo.es', 'usuarios.actualizar', { id: e.id('medico3@demo.es'), email: 'medico3@demo.es', nombre: 'Jorge', categoria: 'Medicina', activo: false });
    esError(e.as('medico1@demo.es', 'companeros.guardias', { userId: e.id('medico3@demo.es') }), 'PERMISO');
  });

  test('companeros.guardias: devuelve solo claves mínimas de guardias futuras de un compañero', () => {
    const r = env.ok('medico1@demo.es', 'companeros.guardias', { userId: env.id('medico2@demo.es') });
    assert.deepEqual(r.map((g) => g.id), [g2.id]);
    assert.deepEqual(Object.keys(r[0]).sort(), ['color', 'fecha', 'fin', 'id', 'inicio', 'tipo']);
  });

  test('companeros.guardias: no ofrece guardias pasadas ni con cambio pendiente', () => {
    const e = crear();
    const pasada = e.guardia('medico2@demo.es', '2026-05-20');
    const futura = e.guardia('medico2@demo.es', '2026-06-24');
    const mia = e.guardia('medico1@demo.es', '2026-06-10');
    let r = e.ok('medico1@demo.es', 'companeros.guardias', { userId: e.id('medico2@demo.es') });
    assert.deepEqual(r.map((g) => g.id), [futura.id]);
    assert.ok(!r.some((g) => g.id === pasada.id));
    e.ok('medico1@demo.es', 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: mia.id, destinatarioId: e.id('medico2@demo.es'), guardiaDestinoId: futura.id });
    r = e.ok('medico3@demo.es', 'companeros.guardias', { userId: e.id('medico2@demo.es') });
    assert.deepEqual(r, []);
  });

  test('cambios.listar: un usuario solo ve propuestas propias o dirigidas a él', () => {
    const e = crear();
    e.permitirCesiones();
    const a = e.guardia('medico1@demo.es', '2026-06-10');
    const c = e.ok('medico1@demo.es', 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: a.id, destinatarioId: e.id('medico2@demo.es') });
    assert.deepEqual(e.ok('medico1@demo.es', 'cambios.listar', {}).map((x) => x.id), [c.id]);
    assert.deepEqual(e.ok('medico2@demo.es', 'cambios.listar', {}).map((x) => x.id), [c.id]);
    assert.deepEqual(e.ok('medico3@demo.es', 'cambios.listar', {}), []);
    assert.deepEqual(e.ok('enfermera1@demo.es', 'cambios.listar', {}), []);
    assert.deepEqual(e.ok('admin@demo.es', 'cambios.listar', {}).map((x) => x.id), [c.id]);
    const txt = JSON.stringify(e.ok('medico2@demo.es', 'cambios.listar', {}));
    assert.ok(!/@demo\.es|pass/i.test(txt));
  });
});
