'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError } = require('./_helpers');

describe('guardias: alta, edición y borrado', () => {
  const env = crear();
  const adm = 'admin@demo.es';
  const R = { desde: '2026-06-01', hasta: '2026-07-31' };
  const nueva = (email, fecha, tipo, extra) => env.as(adm, 'guardias.crear', Object.assign({ userId: env.id(email), fecha, tipoId: (tipo ? env.tipo(tipo) : env.tipoPara(fecha)).id }, extra || {}));

  test('el admin crea una guardia con horario calculado del tipo', () => {
    const g = env.ok(adm, 'guardias.crear', { userId: env.id('medico1@demo.es'), fecha: '2026-06-10', tipoId: env.tipo('Laborable 17 h').id, notas: ' nota ' });
    assert.equal(g.inicio, '2026-06-10T15:00');
    assert.equal(g.fin, '2026-06-11T08:00');
    assert.equal(g.horas, 17);
    assert.equal(g.notas, 'nota');
    assert.equal(g.categoria, 'Medicina');
    const fila = env.guardiaFila(g.id);
    assert.equal(fila.creadoPor, env.id(adm));
  });

  test('la guardia laborable cruza de día y el descanso de 24 h se cuenta desde su fin', () => {
    const n = env.ok(adm, 'guardias.crear', { userId: env.id('enfermera1@demo.es'), fecha: '2026-06-12', tipoId: env.tipo('Laborable 17 h').id });
    assert.equal(n.fin, '2026-06-13T08:00');
    esError(nueva('enfermera1@demo.es', '2026-06-13'), 'REGLAS'); // empezaría a las 08:00, justo al terminar
    const d = nueva('enfermera1@demo.es', '2026-06-14'); // 08:00 del domingo = exactamente 24 h después
    assert.equal(d.ok, true);
    assert.equal(d.datos.inicio, '2026-06-14T08:00');
  });

  test('solapamiento rechazado (misma persona), incluso parcial', () => {
    esError(nueva('medico1@demo.es', '2026-06-10'), 'REGLAS');
  });

  test('guardias contiguas o sin el descanso de 24 h se rechazan; con descanso son válidas', () => {
    const e = crear();
    const lab = (f) => e.as(adm, 'guardias.crear', { userId: e.id('medico1@demo.es'), fecha: f, tipoId: e.tipo('Laborable 17 h').id });
    e.guardia('medico1@demo.es', '2026-06-10'); // 10 15:00 -> 11 08:00
    esError(lab('2026-06-11'), 'REGLAS'); // empieza 15:00 del 11: solo 7 h de descanso
    esError(lab('2026-06-09'), 'REGLAS'); // termina 08:00 del 10, 7 h antes
    assert.equal(lab('2026-06-12').ok, true);
    assert.equal(lab('2026-06-08').ok, true);
  });

  test('personas distintas pueden coincidir', () => {
    assert.equal(nueva('medico2@demo.es', '2026-06-10').ok, true); // otro centro: sin coincidencia
  });

  test('tipo no permitido para la categoría', () => {
    const enf = env.ok('sa@demo.es', 'tipos.guardar', { nombre: 'Solo enfermería', horaInicio: '15:00', duracionHoras: 8, categorias: ['Enfermería'] });
    const med = env.ok('sa@demo.es', 'tipos.guardar', { nombre: 'Solo medicina', horaInicio: '15:00', duracionHoras: 8, categorias: ['Medicina'] });
    const crearCon = (email, t) => env.as(adm, 'guardias.crear', { userId: env.id(email), fecha: '2026-06-20', tipoId: t.id });
    esError(crearCon('medico1@demo.es', enf), 'REGLAS');
    esError(crearCon('enfermera1@demo.es', med), 'REGLAS');
    assert.equal(crearCon('enfermera1@demo.es', enf).ok, true);
  });

  test('fechas inválidas', () => {
    for (const f of ['2026-02-30', '2026-13-01', '2026-00-10', '2026-04-31', '2027-02-29', '26-01-01', '2026-6-1', '1999-12-31', '2101-01-01', '', null, 20260601, {}, [], '2026-06-01T10:00', ' 2026-06-01']) {
      esError(nueva('medico1@demo.es', f, 'Laborable 17 h'), 'DATOS');
    }
    assert.equal(nueva('medico1@demo.es', '2028-02-29', 'Laborable 17 h').ok, true); // bisiesto válido (martes)
  });

  test('ids inválidos, persona o tipo inexistentes, persona inactiva', () => {
    const t = env.tipo('Festivo 24 h').id;
    const sinUuid = (userId, tipoId) => env.as(adm, 'guardias.crear', { userId, fecha: '2026-08-01', tipoId });
    esError(sinUuid('x', t), 'DATOS');
    esError(sinUuid(env.id('medico1@demo.es'), 'x'), 'DATOS');
    esError(sinUuid('00000000-0000-4000-8000-000000000000', t), 'DATOS');
    esError(sinUuid(env.id('medico1@demo.es'), '00000000-0000-4000-8000-000000000000'), 'DATOS');
    esError(env.as(adm, 'guardias.crear', {}), 'DATOS');
    env.ok(adm, 'usuarios.actualizar', { id: env.id('medico3@demo.es'), email: 'medico3@demo.es', nombre: 'Jorge', categoria: 'Medicina', activo: false });
    esError(sinUuid(env.id('medico3@demo.es'), t), 'DATOS');
  });

  test('notas: 500 caracteres aceptados, 501 rechazadas, tipos no textuales rechazados', () => {
    assert.equal(nueva('medico3@demo.es', '2026-09-01', null, { notas: 'a'.repeat(500) }).ok, false); // inactivo
    const ok = nueva('medico2@demo.es', '2026-09-01', null, { notas: 'a'.repeat(500) });
    assert.equal(ok.ok, true);
    esError(nueva('medico2@demo.es', '2026-09-03', null, { notas: 'a'.repeat(501) }), 'DATOS');
    esError(nueva('medico2@demo.es', '2026-09-03', null, { notas: {} }), 'DATOS');
    esError(nueva('medico2@demo.es', '2026-09-03', null, { notas: ['x'] }), 'DATOS');
  });

  test('inyección de fórmulas: se guarda escapado, no se crea ninguna fórmula y se lee igual', () => {
    const casos = ['=HYPERLINK("http://evil.example","clic")', '+1', '-1', '@x', '=1+1', '+cmd|calc', '-2+3', '@SUM(A1)', '  =TRAP()', '\t=tab'];
    let dia = 1;
    for (const n of casos) {
      const fecha = '2026-10-' + String(dia).padStart(2, '0');
      dia += 2; // separadas por el descanso obligatorio
      const g = env.ok(adm, 'guardias.crear', { userId: env.id('medico2@demo.es'), fecha: fecha, tipoId: env.tipoPara(fecha).id, notas: n });
      const esperado = n.trim();
      assert.equal(g.notas, esperado);
      assert.equal(env.guardiaFila(g.id).notas, esperado);
      const leida = env.ok('medico2@demo.es', 'guardias.listar', { desde: fecha, hasta: fecha }).find((x) => x.id === g.id);
      assert.equal(leida.notas, esperado);
      // también al actualizar
      const act = env.ok(adm, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: fecha, tipoId: g.tipoId, notas: n });
      assert.equal(act.notas, esperado);
    }
    assert.deepEqual(env.libro.formulas, []);
  });

  test('inyección de fórmulas en otros campos de texto (usuarios, cambios, tipos)', () => {
    const e = crear();
    e.permitirCesiones();
    e.ok('admin@demo.es', 'usuarios.crear', { email: 'f@demo.es', nombre: '=cmd()', apellidos: '+1', categoria: 'TES', colegiado: '' });
    const a = e.guardia('medico1@demo.es', '2026-06-10');
    const c = e.ok('medico1@demo.es', 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: a.id, destinatarioId: e.id('medico2@demo.es'), motivo: '=HYPERLINK("x")' });
    e.ok('medico2@demo.es', 'cambios.responder', { id: c.id, aceptar: true });
    e.ok('admin@demo.es', 'cambios.resolver', { id: c.id, aprobar: false, comentario: '@evil' });
    e.ok('sa@demo.es', 'tipos.guardar', { nombre: '=tipo', horaInicio: '10:00', duracionHoras: 4, color: '#112233', categorias: ['TES'] });
    assert.deepEqual(e.libro.formulas, []);
    assert.equal(e.cambioFila(c.id).motivo, '=HYPERLINK("x")');
    assert.equal(e.cambioFila(c.id).comentario, '@evil');
    assert.equal(e.filas('Usuarios').find((u) => u.email === 'f@demo.es').nombre, '=cmd()');
  });

  test('actualizar: cambia persona/fecha/tipo y excluye la propia guardia del solapamiento', () => {
    const e = crear();
    const g = e.guardia('medico1@demo.es', '2026-06-10');
    const mismo = e.ok(adm, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: '2026-06-10', tipoId: g.tipoId, notas: 'nueva' });
    assert.equal(mismo.notas, 'nueva');
    const otra = e.ok(adm, 'guardias.actualizar', { id: g.id, userId: e.id('medico2@demo.es'), fecha: '2026-06-15', tipoId: g.tipoId });
    assert.equal(otra.userId, e.id('medico2@demo.es'));
    assert.equal(otra.inicio, '2026-06-15T15:00');
    const h = e.guardia('medico2@demo.es', '2026-06-17');
    esError(e.as(adm, 'guardias.actualizar', { id: h.id, userId: h.userId, fecha: '2026-06-15', tipoId: h.tipoId }), 'REGLAS');
    esError(e.as(adm, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: '2026-02-30', tipoId: g.tipoId }), 'DATOS');
    esError(e.as(adm, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: '2026-06-16', tipoId: e.tipo('Festivo 24 h').id }), 'REGLAS');
    esError(e.as(adm, 'guardias.actualizar', { id: '00000000-0000-4000-8000-000000000000', userId: g.userId, fecha: '2026-06-15', tipoId: g.tipoId }), 'NO_ENCONTRADO');
    esError(e.as(adm, 'guardias.actualizar', { id: 'x' }), 'DATOS');
  });

  test('eliminar: borra la fila, el segundo intento da NO_ENCONTRADO', () => {
    const e = crear();
    const g = e.guardia('medico1@demo.es', '2026-06-10');
    e.ok(adm, 'guardias.eliminar', { id: g.id });
    assert.equal(e.guardiaFila(g.id), undefined);
    esError(e.as(adm, 'guardias.eliminar', { id: g.id }), 'NO_ENCONTRADO');
    esError(e.as(adm, 'guardias.eliminar', {}), 'DATOS');
    assert.deepEqual(e.ok(adm, 'guardias.listar', R), []);
  });

  test('un usuario no puede crear, actualizar ni borrar', () => {
    const e = crear();
    const g = e.guardia('medico1@demo.es', '2026-06-10');
    esError(e.as('medico1@demo.es', 'guardias.crear', { userId: e.id('medico1@demo.es'), fecha: '2026-06-20', tipoId: g.tipoId }), 'PERMISO');
    esError(e.as('medico1@demo.es', 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: '2026-06-20', tipoId: g.tipoId }), 'PERMISO');
    esError(e.as('medico1@demo.es', 'guardias.eliminar', { id: g.id }), 'PERMISO');
    assert.ok(e.guardiaFila(g.id));
  });

  test('guardias.listar: rangos', () => {
    const e = crear();
    const g = e.guardia('medico1@demo.es', '2026-06-10'); // 10 15:00 -> 11 08:00
    const ids = (d, h) => e.ok('medico1@demo.es', 'guardias.listar', { desde: d, hasta: h }).map((x) => x.id);
    assert.deepEqual(ids('2026-06-11', '2026-06-11'), [g.id]); // solapa por la mañana del día 11
    assert.deepEqual(ids('2026-06-12', '2026-06-12'), []);
    assert.deepEqual(ids('2026-06-09', '2026-06-09'), []);
    // 400 días permitido, 401 no, invertido no
    const r = (d, h) => e.as('medico1@demo.es', 'guardias.listar', { desde: d, hasta: h });
    assert.equal(r('2026-01-01', '2027-02-05').ok, true); // 400 días
    esError(r('2026-01-01', '2027-02-06'), 'DATOS'); // 401
    esError(r('2026-06-10', '2026-06-09'), 'DATOS');
    esError(r('2026-02-30', '2026-03-05'), 'DATOS');
    esError(r(undefined, '2026-03-05'), 'DATOS');
    esError(e.as('medico1@demo.es', 'guardias.listar', {}), 'DATOS');
  });

  test('guardias.listar marca cambioPendiente', () => {
    const e = crear();
    const g = e.guardia('medico1@demo.es', '2026-06-10');
    assert.equal(e.ok('medico1@demo.es', 'guardias.listar', R)[0].cambioPendiente, false);
    const g2 = e.guardia('medico2@demo.es', '2026-06-12');
    e.ok('medico1@demo.es', 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: g.id, destinatarioId: e.id('medico2@demo.es'), guardiaDestinoId: g2.id });
    assert.equal(e.ok('medico1@demo.es', 'guardias.listar', R)[0].cambioPendiente, true);
  });
});

describe('tipos de guardia (sa)', () => {
  const env = crear();
  test('crear, validar y eliminar tipos', () => {
    const t = env.ok('sa@demo.es', 'tipos.guardar', { nombre: 'Tarde', horaInicio: '15:00', duracionHoras: 8, color: '#AABBCC', categorias: ['Enfermería'] });
    assert.equal(t.color, '#aabbcc');
    esError(env.as('sa@demo.es', 'tipos.guardar', { nombre: 'X', horaInicio: '25:00', duracionHoras: 8 }), 'DATOS');
    esError(env.as('sa@demo.es', 'tipos.guardar', { nombre: 'X', horaInicio: '10:00', duracionHoras: 0 }), 'DATOS');
    esError(env.as('sa@demo.es', 'tipos.guardar', { nombre: 'X', horaInicio: '10:00', duracionHoras: 49 }), 'DATOS');
    esError(env.as('sa@demo.es', 'tipos.guardar', { nombre: 'X', horaInicio: '10:00', duracionHoras: 8, color: 'red' }), 'DATOS');
    esError(env.as('sa@demo.es', 'tipos.guardar', { nombre: 'X', horaInicio: '10:00', duracionHoras: 8, categorias: ['Inventada'] }), 'DATOS');
    esError(env.as('sa@demo.es', 'tipos.guardar', { nombre: '', horaInicio: '10:00', duracionHoras: 8 }), 'DATOS');
    env.ok('sa@demo.es', 'guardias.crear', { userId: env.id('enfermera1@demo.es'), fecha: '2026-06-10', tipoId: t.id });
    esError(env.as('sa@demo.es', 'tipos.eliminar', { id: t.id }), 'EN_USO');
    esError(env.as('sa@demo.es', 'tipos.guardar', { id: t.id, nombre: 'Tarde', horaInicio: '16:00', duracionHoras: 8, categorias: ['Enfermería'] }), 'EN_USO');
    const libre = env.ok('sa@demo.es', 'tipos.guardar', { nombre: 'Libre', horaInicio: '10:00', duracionHoras: 2 });
    assert.equal(env.as('sa@demo.es', 'tipos.eliminar', { id: libre.id }).ok, true);
  });

  test('un tipo desactivado no se puede asignar', () => {
    const t = env.ok('sa@demo.es', 'tipos.guardar', { nombre: 'Off', horaInicio: '10:00', duracionHoras: 2, activo: false });
    esError(env.as('sa@demo.es', 'guardias.crear', { userId: env.id('medico1@demo.es'), fecha: '2026-07-01', tipoId: t.id }), 'DATOS');
  });
});
