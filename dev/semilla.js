'use strict';
/** Crea un entorno simulado con datos de demostración (solo para desarrollo y pruebas). */
const { crearEntorno, derivarPassword, tokenDeCorreo } = require('./gas-mock');

const PASSWORD_DEMO = 'demo-guardias-2026';

function fechaLocal(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * @param {object} op  { urlWeb, conGuardias, reloj, verbose }
 * @returns entorno + { tokens: {email: token}, usuarios: {email: usuario}, tipos, pw }
 */
function crearEntornoDemo(op = {}) {
  const env = crearEntorno({ reloj: op.reloj, verbose: op.verbose });
  const c = env.contexto;
  Object.assign(c.SETUP, {
    NOMBRE_CENTRO: 'Centro de Salud Demo',
    URL_WEB: op.urlWeb || 'http://localhost:8080/',
    EMAIL_SA: 'sa@demo.es',
    NOMBRE_SA: 'Desarrollador',
    CATEGORIA_SA: 'Medicina'
  });
  c.instalar();

  const pw = derivarPassword(PASSWORD_DEMO);
  const activar = (email) => {
    const correo = [...env.correos].reverse().find((m) => m.to === email);
    const r = env.llamar('auth.restablecer', { token: tokenDeCorreo(correo), password: pw });
    if (!r.ok) throw new Error('No se pudo activar ' + email + ': ' + JSON.stringify(r));
  };
  const login = (email) => {
    const r = env.llamar('auth.login', { identificador: email, password: pw });
    if (!r.ok) throw new Error('Login fallido ' + email + ': ' + JSON.stringify(r));
    return r.datos.token;
  };

  activar('sa@demo.es');
  const tokens = { 'sa@demo.es': login('sa@demo.es') };
  const usuarios = {};

  // Centros de demostración (en producción se configuran en la pestaña Config)
  const cfg = c.tabla_('Config');
  const centros = cfg.buscar('clave', 'CENTROS');
  centros.valor = 'Centro de Salud Norte,Centro de Salud Sur';
  cfg.actualizar(centros);

  const N = 'Centro de Salud Norte', S = 'Centro de Salud Sur';
  const personal = [
    { email: 'admin@demo.es', nombre: 'Ana', apellidos: 'Admin Ruiz', categoria: 'Enfermería', rol: 'admin', colegiado: '28123456', centro: N, tipoPersonal: 'eap' },
    { email: 'medico1@demo.es', nombre: 'Luis', apellidos: 'García Pérez', categoria: 'Medicina', rol: 'usuario', colegiado: '280811111', centro: N, tipoPersonal: 'eap' },
    { email: 'medico2@demo.es', nombre: 'Marta', apellidos: 'López Sanz', categoria: 'Medicina', rol: 'usuario', colegiado: '280822222', centro: S, tipoPersonal: 'eap' },
    { email: 'medico3@demo.es', nombre: 'Jorge', apellidos: 'Martín Gil', categoria: 'Medicina', rol: 'usuario', colegiado: '', centro: '', tipoPersonal: 'ac' },
    { email: 'medico4@demo.es', nombre: 'Elena', apellidos: 'Castro Ruiz', categoria: 'Medicina', rol: 'usuario', colegiado: '280844444', centro: '', tipoPersonal: 'ac' },
    { email: 'medico5@demo.es', nombre: 'Antonio', apellidos: 'Pardo Mira', categoria: 'Medicina', rol: 'usuario', colegiado: '280855555', centro: N, tipoPersonal: 'eap' },
    { email: 'medico6@demo.es', nombre: 'Beatriz', apellidos: 'Soler Amat', categoria: 'Medicina', rol: 'usuario', colegiado: '280877777', centro: S, tipoPersonal: 'eap' },
    { email: 'mir1@demo.es', nombre: 'Sergio', apellidos: 'Vidal Soler', categoria: 'Medicina', rol: 'usuario', colegiado: '280866666', centro: N, tipoPersonal: 'residente' },
    { email: 'enfermera1@demo.es', nombre: 'Lucía', apellidos: 'Romero Vega', categoria: 'Enfermería', rol: 'usuario', colegiado: '28555555', centro: N, tipoPersonal: 'eap' },
    { email: 'enfermero2@demo.es', nombre: 'Pablo', apellidos: 'Navarro Cruz', categoria: 'Enfermería', rol: 'usuario', colegiado: '', centro: S, tipoPersonal: 'eap' },
    { email: 'enfermera3@demo.es', nombre: 'Carmen', apellidos: 'Ibáñez Sala', categoria: 'Enfermería', rol: 'usuario', colegiado: '28777777', centro: '', tipoPersonal: 'ac' },
    { email: 'celador1@demo.es', nombre: 'Rosa', apellidos: 'Díaz Moreno', categoria: 'Celador', rol: 'usuario', colegiado: '', centro: '', tipoPersonal: 'ac' },
    { email: 'tes1@demo.es', nombre: 'Iván', apellidos: 'Serrano Ortiz', categoria: 'TES', rol: 'usuario', colegiado: '', centro: '', tipoPersonal: 'ac' }
  ];
  for (const p of personal) {
    const r = env.llamar('usuarios.crear', p, tokens['sa@demo.es']);
    if (!r.ok) throw new Error(JSON.stringify(r));
    usuarios[p.email] = r.datos;
    activar(p.email);
    tokens[p.email] = login(p.email);
  }
  usuarios['sa@demo.es'] = env.llamar('auth.yo', {}, tokens['sa@demo.es']).datos;

  const datosConfig = env.llamar('config.datos', {}, tokens['sa@demo.es']).datos;
  const tipos = datosConfig.tipos;
  const tipo = (n) => tipos.find((t) => t.nombre === n);
  const exigir = (r) => { if (!r.ok) throw new Error(JSON.stringify(r)); return r.datos; };
  const comoSa = (accion, datos) => exigir(env.llamar(accion, datos, tokens['sa@demo.es']));

  const hoy = new Date(op.reloj ? op.reloj() : Date.now());
  const anio = hoy.getFullYear();
  // Ampliación voluntaria de horas y exención por edad (Cap. III y VIII)
  comoSa('limites.guardar', { userId: usuarios['medico1@demo.es'].id, anio: String(anio), horasMax: 600, nota: 'Solicitada en noviembre' });
  comoSa('limites.guardar', { userId: usuarios['medico5@demo.es'].id, anio: String(anio), exento: true, nota: 'Exención por edad concedida' });
  comoSa('limites.guardar', { userId: usuarios['medico5@demo.es'].id, anio: String(anio + 1), exento: true, nota: 'Exención por edad concedida' });

  if (op.conGuardias !== false) {
    // Cuadrante definitivo: mes actual y siguiente, generado automáticamente y publicado
    const p1 = comoSa('periodos.guardar', { nombre: 'Cuadrante definitivo', desde: fechaLocal(new Date(anio, hoy.getMonth(), 1)),
      hasta: fechaLocal(new Date(anio, hoy.getMonth() + 2, 0)) });
    comoSa('periodos.autocompletar', { id: p1.id, categorias: ['Medicina', 'Enfermería', 'Celador', 'TES'] });
    comoSa('periodos.publicar', { id: p1.id });
    // Propuesta provisional: los dos meses siguientes, en borrador
    const p2 = comoSa('periodos.guardar', { nombre: 'Propuesta siguiente', desde: fechaLocal(new Date(anio, hoy.getMonth() + 2, 1)),
      hasta: fechaLocal(new Date(anio, hoy.getMonth() + 4, 0)), fechaLimite: fechaLocal(new Date(anio, hoy.getMonth() + 1, 15)) });
    comoSa('periodos.autocompletar', { id: p2.id, categorias: ['Medicina', 'Enfermería'] });
  }
  env.correos.length = 0;
  return Object.assign(env, { tokens, usuarios, tipos, tipo, pw, PASSWORD_DEMO, login, fechaLocal });
}

module.exports = { crearEntornoDemo, PASSWORD_DEMO, fechaLocal };
