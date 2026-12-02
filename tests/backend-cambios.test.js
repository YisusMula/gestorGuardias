'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError, DIA, HORA } = require('./_helpers');

const M1 = 'medico1@demo.es', M2 = 'medico2@demo.es', M3 = 'medico3@demo.es';
const ENF = 'enfermera1@demo.es', ADM = 'admin@demo.es';
const ID0 = '00000000-0000-4000-8000-000000000000';

/** Entorno con cesiones habilitadas y medico1 (G1, miércoles 10-jun) y medico2 (G2, viernes 12-jun), ambas laborables de 17 h. */
function escenario() {
  const env = crear();
  env.permitirCesiones();
  env.G1 = env.guardia(M1, '2026-06-10');
  env.G2 = env.guardia(M2, '2026-06-12');
  env.cesion = (extra) => env.as(M1, 'cambios.crear', Object.assign({ tipo: 'cesion', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M2) }, extra || {}));
  env.intercambio = (extra) => env.as(M1, 'cambios.crear', Object.assign({ tipo: 'intercambio', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M2), guardiaDestinoId: env.G2.id }, extra || {}));
  return env;
}

describe('cambios: flujos completos', () => {
  test('cesión: proponer -> compañero acepta -> admin aprueba -> cambia el titular', () => {
    const env = escenario();
    env.correos.length = 0;
    const c = env.cesion({ motivo: 'Boda' });
    assert.equal(c.ok, true);
    assert.equal(c.datos.estado, 'pendiente_companero');
    assert.equal(c.datos.tipo, 'cesion');
    assert.equal(c.datos.motivo, 'Boda');
    assert.equal(c.datos.guardiaDestino, null);
    assert.equal(env.correos.length, 1);
    assert.equal(env.correos[0].to, M2);

    const r = env.ok(M2, 'cambios.responder', { id: c.datos.id, aceptar: true });
    assert.equal(r.estado, 'pendiente_admin');
    assert.ok(env.correos.some((m) => m.to === ADM), 'se avisa a los administradores');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1), 'aún no cambia');

    const a = env.ok(ADM, 'cambios.resolver', { id: c.datos.id, aprobar: true, comentario: 'ok' });
    assert.equal(a.estado, 'aprobado');
    assert.equal(a.comentario, 'ok');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M2));
    assert.equal(env.guardiaFila(env.G2.id).userId, env.id(M2));
    assert.equal(env.cambioFila(c.datos.id).resueltoPor, env.id(ADM));
    assert.ok(env.correos.some((m) => m.to === M1 && /aprobado/.test(m.subject)));
    assert.ok(env.correos.some((m) => m.to === M2 && /aprobado/.test(m.subject)));
    assert.deepEqual(env.ok(M1, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' }), []);
  });

  test('intercambio: proponer -> aceptar -> aprobar -> se intercambian los titulares', () => {
    const env = escenario();
    const c = env.intercambio({ motivo: 'x' });
    assert.equal(c.ok, true);
    assert.equal(c.datos.guardiaOrigen.id, env.G1.id);
    assert.equal(c.datos.guardiaDestino.id, env.G2.id);
    env.ok(M2, 'cambios.responder', { id: c.datos.id, aceptar: true });
    env.ok(ADM, 'cambios.resolver', { id: c.datos.id, aprobar: true });
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M2));
    assert.equal(env.guardiaFila(env.G2.id).userId, env.id(M1));
  });

  test('el admin puede rechazar: no cambia nada y queda comentario', () => {
    const env = escenario();
    const c = env.intercambio().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    const r = env.ok(ADM, 'cambios.resolver', { id: c.id, aprobar: false, comentario: 'no procede' });
    assert.equal(r.estado, 'rechazado');
    assert.equal(r.comentario, 'no procede');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
    assert.equal(env.guardiaFila(env.G2.id).userId, env.id(M2));
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ESTADO');
  });

  test('el compañero rechaza: estado rechazado_companero, se avisa al solicitante y se libera la guardia', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.correos.length = 0;
    const r = env.ok(M2, 'cambios.responder', { id: c.id, aceptar: false });
    assert.equal(r.estado, 'rechazado_companero');
    assert.ok(env.correos.some((m) => m.to === M1));
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
    assert.equal(env.cesion().ok, true, 'puede volver a proponerse');
    esError(env.as(M2, 'cambios.responder', { id: c.id, aceptar: true }), 'ESTADO');
  });

  test('el solicitante cancela mientras está pendiente (en ambos estados pendientes)', () => {
    const env = escenario();
    const c = env.cesion().datos;
    assert.equal(env.ok(M1, 'cambios.cancelar', { id: c.id }).estado, 'cancelado');
    esError(env.as(M1, 'cambios.cancelar', { id: c.id }), 'ESTADO');
    esError(env.as(M2, 'cambios.responder', { id: c.id, aceptar: true }), 'ESTADO');

    const d = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: d.id, aceptar: true });
    assert.equal(env.ok(M1, 'cambios.cancelar', { id: d.id }).estado, 'cancelado');
    esError(env.as(ADM, 'cambios.resolver', { id: d.id, aprobar: true }), 'ESTADO');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
  });

  test('solo el solicitante puede cancelar', () => {
    const env = escenario();
    const c = env.cesion().datos;
    esError(env.as(M2, 'cambios.cancelar', { id: c.id }), 'PERMISO');
    esError(env.as(M3, 'cambios.cancelar', { id: c.id }), 'PERMISO');
    esError(env.as(ADM, 'cambios.cancelar', { id: c.id }), 'PERMISO');
  });

  test('tras aprobar, el nuevo titular puede volver a ceder la guardia', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    env.ok(ADM, 'cambios.resolver', { id: c.id, aprobar: true });
    const d = env.as(M2, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M3) });
    assert.equal(d.ok, true);
  });
});

describe('cambios: validaciones al proponer', () => {
  test('no se puede proponer con una guardia ajena, ni como admin', () => {
    const env = escenario();
    esError(env.as(M2, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M3) }), 'PERMISO');
    esError(env.as(ADM, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: env.G1.id, destinatarioId: env.id(M3) }), 'PERMISO');
    esError(env.as(M1, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: ID0, destinatarioId: env.id(M2) }), 'PERMISO');
  });

  test('no se puede proponer a otra categoría', () => {
    const env = escenario();
    esError(env.cesion({ destinatarioId: env.id(ENF) }), 'PERMISO');
    esError(env.cesion({ destinatarioId: env.id('celador1@demo.es') }), 'PERMISO');
  });

  test('destinatario inválido: uno mismo, inactivo, inexistente, malformado', () => {
    const env = escenario();
    esError(env.cesion({ destinatarioId: env.id(M1) }), 'DATOS');
    esError(env.cesion({ destinatarioId: ID0 }), 'DATOS');
    esError(env.cesion({ destinatarioId: 'x' }), 'DATOS');
    esError(env.cesion({ destinatarioId: undefined }), 'DATOS');
    env.ok(ADM, 'usuarios.actualizar', { id: env.id(M3), email: M3, nombre: 'Jorge', categoria: 'Medicina', activo: false });
    esError(env.cesion({ destinatarioId: env.id(M3) }), 'DATOS');
  });

  test('tipo de cambio inválido', () => {
    const env = escenario();
    for (const t of [undefined, '', 'regalo', 'CESION', {}, ['cesion']]) esError(env.cesion({ tipo: t }), 'DATOS');
  });

  test('no se pueden proponer guardias pasadas ni ya comenzadas', () => {
    const env = escenario();
    const pasada = env.guardia(M1, '2026-05-20');
    esError(env.cesion({ guardiaOrigenId: pasada.id }), 'DATOS');
    // la guardia laborable de hoy (2026-06-01) empieza a las 15:00; a las 16:00 (Madrid) ya ha comenzado
    const hoy = env.guardia(M1, '2026-06-01');
    env.avanzar(4 * HORA);
    esError(env.cesion({ guardiaOrigenId: hoy.id }), 'DATOS');
    const pasada2 = env.guardia(M2, '2026-05-25');
    esError(env.intercambio({ guardiaDestinoId: pasada2.id }), 'DATOS');
    assert.equal(env.filas('Cambios').length, 0);
  });

  test('intercambio: la guardia destino debe ser del destinatario y existir', () => {
    const env = escenario();
    const g3 = env.guardia(M3, '2026-06-14');
    esError(env.intercambio({ guardiaDestinoId: g3.id }), 'DATOS');
    esError(env.intercambio({ guardiaDestinoId: env.G1.id }), 'DATOS');
    esError(env.intercambio({ guardiaDestinoId: undefined }), 'DATOS');
    esError(env.intercambio({ guardiaDestinoId: ID0 }), 'DATOS');
  });

  test('motivo demasiado largo', () => {
    const env = escenario();
    esError(env.cesion({ motivo: 'a'.repeat(301) }), 'DATOS');
    assert.equal(env.cesion({ motivo: 'a'.repeat(300) }).ok, true);
  });

  test('solo una propuesta pendiente por guardia (origen o destino)', () => {
    const env = escenario();
    assert.equal(env.cesion().ok, true);
    esError(env.cesion({ destinatarioId: env.id(M3) }), 'DUPLICADO');
    esError(env.intercambio(), 'DUPLICADO');

    const env2 = escenario();
    assert.equal(env2.intercambio().ok, true);
    const g3 = env2.guardia(M3, '2026-06-16');
    esError(env2.as(M3, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: g3.id, destinatarioId: env2.id(M2), guardiaDestinoId: env2.G2.id }), 'DUPLICADO');
    esError(env2.as(M2, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: env2.G2.id, destinatarioId: env2.id(M3) }), 'DUPLICADO');
  });

  test('tras cancelarse una propuesta, la guardia vuelve a estar disponible', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M1, 'cambios.cancelar', { id: c.id });
    assert.equal(env.cesion().ok, true);
  });

  test('se prohíbe un solapamiento en el momento de proponer', () => {
    const env = escenario();
    env.guardia(M2, '2026-06-10');
    esError(env.cesion(), 'REGLAS');
    const env2 = escenario();
    env2.guardia(M1, '2026-06-12');
    esError(env2.intercambio(), 'REGLAS');
  });

  test('usuario no autenticado no puede proponer', () => {
    const env = escenario();
    esError(env.llamar('cambios.crear', { tipo: 'cesion' }), 'NO_AUTENTICADO');
  });
});

describe('cambios: permisos de respuesta y resolución', () => {
  test('solo el destinatario responde: ni solicitante, ni terceros, ni admin', () => {
    const env = escenario();
    const c = env.cesion().datos;
    for (const quien of [M1, M3, ADM, 'sa@demo.es']) esError(env.as(quien, 'cambios.responder', { id: c.id, aceptar: true }), 'PERMISO');
    assert.equal(env.cambioFila(c.id).estado, 'pendiente_companero');
  });

  test('el destinatario (usuario) no puede resolver como admin; tampoco el solicitante', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    esError(env.as(M2, 'cambios.resolver', { id: c.id, aprobar: true }), 'PERMISO');
    esError(env.as(M1, 'cambios.resolver', { id: c.id, aprobar: true }), 'PERMISO');
    assert.equal(env.cambioFila(c.id).estado, 'pendiente_admin');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
  });

  test('un admin no puede resolver una propuesta aún pendiente del compañero', () => {
    const env = escenario();
    const c = env.cesion().datos;
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ESTADO');
  });

  test('ids inexistentes o inválidos', () => {
    const env = escenario();
    esError(env.as(M2, 'cambios.responder', { id: ID0, aceptar: true }), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'cambios.resolver', { id: ID0, aprobar: true }), 'NO_ENCONTRADO');
    esError(env.as(M1, 'cambios.cancelar', { id: 'x' }), 'DATOS');
    esError(env.as(ADM, 'cambios.resolver', {}), 'DATOS');
  });

  test('comentario de resolución demasiado largo', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: false, comentario: 'a'.repeat(301) }), 'DATOS');
  });
});

describe('cambios: anulación y revalidación', () => {
  test('el admin modifica la asignación de una guardia: las propuestas pendientes se anulan', () => {
    const env = escenario();
    const c = env.intercambio().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    env.ok(ADM, 'guardias.actualizar', { id: env.G2.id, userId: env.id(M2), fecha: '2026-06-15', tipoId: env.G2.tipoId });
    const f = env.cambioFila(c.id);
    assert.equal(f.estado, 'anulado');
    assert.ok(f.comentario);
    assert.equal(f.resueltoPor, env.id(ADM));
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ESTADO');
  });

  test('modificar solo las notas no anula la propuesta', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(ADM, 'guardias.actualizar', { id: env.G1.id, userId: env.id(M1), fecha: '2026-06-10', tipoId: env.G1.tipoId, notas: 'solo nota' });
    assert.equal(env.cambioFila(c.id).estado, 'pendiente_companero');
  });

  test('el admin borra la guardia: las propuestas (como origen o destino) se anulan', () => {
    const env = escenario();
    const c = env.intercambio().datos;
    env.ok(ADM, 'guardias.eliminar', { id: env.G2.id });
    assert.equal(env.cambioFila(c.id).estado, 'anulado');
    const lista = env.ok(M1, 'cambios.listar', {});
    assert.equal(lista[0].estado, 'anulado');
    assert.equal(lista[0].guardiaDestino, null);
    esError(env.as(M2, 'cambios.responder', { id: c.id, aceptar: true }), 'ESTADO');
    assert.equal(env.cesion().ok, true, 'la guardia origen quedó libre');
  });

  test('las propuestas ya resueltas no se tocan al borrar la guardia', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M1, 'cambios.cancelar', { id: c.id });
    env.ok(ADM, 'guardias.eliminar', { id: env.G1.id });
    assert.equal(env.cambioFila(c.id).estado, 'cancelado');
  });

  test('desactivar o cambiar de categoría a una persona anula sus propuestas pendientes', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(ADM, 'usuarios.actualizar', { id: env.id(M2), email: M2, nombre: 'Marta', apellidos: 'López Sanz', categoria: 'Medicina', activo: false });
    assert.equal(env.cambioFila(c.id).estado, 'anulado');

    const env2 = escenario();
    const d = env2.cesion().datos;
    env2.ok(ADM, 'usuarios.actualizar', { id: env2.id(M2), email: M2, nombre: 'Marta', categoria: 'TES' });
    assert.equal(env2.cambioFila(d.id).estado, 'anulado');
  });

  test('aprobación revalidada: si la guardia ya ha comenzado, la propuesta queda ANULADA', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    env.avanzar(10 * DIA);
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ANULADO');
    assert.equal(env.cambioFila(c.id).estado, 'anulado');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
  });

  test('el compañero no puede aceptar una guardia que ya comenzó (se anula)', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.avanzar(10 * DIA);
    esError(env.as(M2, 'cambios.responder', { id: c.id, aceptar: true }), 'ANULADO');
    assert.equal(env.cambioFila(c.id).estado, 'anulado');
  });

  test('aprobación revalidada: si la guardia cambió de titular fuera de la API, queda ANULADA', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    const fila = env.guardiaFila(env.G1.id);
    fila.userId = env.id(M3);
    env.contexto.tabla_('Guardias').actualizar(fila);
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ANULADO');
    assert.equal(env.cambioFila(c.id).estado, 'anulado');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M3));
  });

  test('aprobación revalidada: el destinatario cambia de categoría fuera de la API', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    const u = env.filas('Usuarios').find((x) => x.id === env.id(M2));
    u.categoria = 'TES';
    env.contexto.tabla_('Usuarios').actualizar(u);
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ANULADO');
  });

  test('solapamiento aparecido tras proponer: se impide al aceptar y al aprobar, sin intercambiar nada', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.guardia(M2, '2026-06-10');
    esError(env.as(M2, 'cambios.responder', { id: c.id, aceptar: true }), 'REGLAS');
    assert.equal(env.cambioFila(c.id).estado, 'pendiente_companero');

    const env2 = escenario();
    const d = env2.cesion().datos;
    env2.ok(M2, 'cambios.responder', { id: d.id, aceptar: true });
    env2.guardia(M2, '2026-06-10');
    esError(env2.as(ADM, 'cambios.resolver', { id: d.id, aprobar: true }), 'REGLAS');
    assert.equal(env2.guardiaFila(env2.G1.id).userId, env2.id(M1));
    assert.equal(env2.cambioFila(d.id).estado, 'pendiente_admin');
    assert.equal(env2.ok(ADM, 'cambios.resolver', { id: d.id, aprobar: false }).estado, 'rechazado');
  });

  test('intercambio: un solapamiento tras el canje se detecta en la aprobación', () => {
    const env = escenario();
    const c = env.intercambio().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    env.guardia(M1, '2026-06-12');
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'REGLAS');
    assert.equal(env.guardiaFila(env.G1.id).userId, env.id(M1));
    assert.equal(env.guardiaFila(env.G2.id).userId, env.id(M2));
  });

  test('no se puede aprobar dos veces (doble clic)', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(M2, 'cambios.responder', { id: c.id, aceptar: true });
    env.ok(ADM, 'cambios.resolver', { id: c.id, aprobar: true });
    esError(env.as(ADM, 'cambios.resolver', { id: c.id, aprobar: true }), 'ESTADO');
    esError(env.as(M2, 'cambios.responder', { id: c.id, aceptar: false }), 'ESTADO');
  });

  test('desactivar al solicitante revoca su sesión y anula su propuesta', () => {
    const env = escenario();
    const c = env.cesion().datos;
    env.ok(ADM, 'usuarios.actualizar', { id: env.id(M1), email: M1, nombre: 'Luis', categoria: 'Medicina', activo: false });
    esError(env.as(M1, 'cambios.cancelar', { id: c.id }), 'NO_AUTENTICADO');
    assert.equal(env.cambioFila(c.id).estado, 'anulado');
  });
});

describe('cambios: auditoría y correo', () => {
  test('los correos escapan HTML y la auditoría registra la propuesta', () => {
    const env = escenario();
    env.ok(ADM, 'usuarios.actualizar', { id: env.id(M1), email: M1, nombre: '<b>Luis</b>', apellidos: '<script>x</script>', categoria: 'Medicina' });
    env.correos.length = 0;
    env.cesion();
    assert.ok(!/<script>/.test(env.correos[0].htmlBody));
    assert.ok(env.filas('Auditoria').map((a) => a.accion).includes('cambio_propuesto'));
  });

  test('si el envío de correo falla, la operación continúa', () => {
    const env = escenario();
    env.contexto.MailApp.sendEmail = () => { throw new Error('cuota'); };
    const r = env.cesion();
    assert.equal(r.ok, true);
    assert.ok(env.filas('Auditoria').some((a) => a.accion === 'correo_fallido'));
  });
});

describe('cambios: cesiones desactivadas por defecto (Cap. VI)', () => {
  test('la cesión se rechaza con REGLAS y no se crea ninguna propuesta; la permuta sigue permitida', () => {
    const env = crear();
    const g1 = env.guardia(M1, '2026-06-10');
    const g2 = env.guardia(M2, '2026-06-12');
    const r = esError(env.as(M1, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: g1.id, destinatarioId: env.id(M2) }), 'REGLAS');
    assert.match(r.error.mensaje, /permuta/i);
    assert.equal(env.filas('Cambios').length, 0);
    const ok = env.as(M1, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: g1.id, destinatarioId: env.id(M2), guardiaDestinoId: g2.id });
    assert.equal(ok.ok, true);
  });

  test('con PERMITIR_CESIONES=si la cesión se acepta', () => {
    const env = crear();
    env.permitirCesiones();
    const g1 = env.guardia(M1, '2026-06-10');
    assert.equal(env.as(M1, 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: g1.id, destinatarioId: env.id(M2) }).ok, true);
  });
});
