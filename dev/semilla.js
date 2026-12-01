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

  const personal = [
    { email: 'admin@demo.es', nombre: 'Ana', apellidos: 'Admin Ruiz', categoria: 'Enfermería', rol: 'admin', colegiado: '28123456' },
    { email: 'medico1@demo.es', nombre: 'Luis', apellidos: 'García Pérez', categoria: 'Medicina', rol: 'usuario', colegiado: '280811111' },
    { email: 'medico2@demo.es', nombre: 'Marta', apellidos: 'López Sanz', categoria: 'Medicina', rol: 'usuario', colegiado: '280822222' },
    { email: 'medico3@demo.es', nombre: 'Jorge', apellidos: 'Martín Gil', categoria: 'Medicina', rol: 'usuario', colegiado: '' },
    { email: 'enfermera1@demo.es', nombre: 'Lucía', apellidos: 'Romero Vega', categoria: 'Enfermería', rol: 'usuario', colegiado: '28555555' },
    { email: 'enfermero2@demo.es', nombre: 'Pablo', apellidos: 'Navarro Cruz', categoria: 'Enfermería', rol: 'usuario', colegiado: '' },
    { email: 'celador1@demo.es', nombre: 'Rosa', apellidos: 'Díaz Moreno', categoria: 'Celador', rol: 'usuario', colegiado: '' },
    { email: 'tes1@demo.es', nombre: 'Iván', apellidos: 'Serrano Ortiz', categoria: 'TES', rol: 'usuario', colegiado: '' }
  ];
  for (const p of personal) {
    const r = env.llamar('usuarios.crear', p, tokens['sa@demo.es']);
    if (!r.ok) throw new Error(JSON.stringify(r));
    usuarios[p.email] = r.datos;
    activar(p.email);
    tokens[p.email] = login(p.email);
  }
  usuarios['sa@demo.es'] = env.llamar('auth.yo', {}, tokens['sa@demo.es']).datos;

  const tipos = env.llamar('config.datos', {}, tokens['sa@demo.es']).datos.tipos;
  const tipo = (n) => tipos.find((t) => t.nombre === n);

  if (op.conGuardias !== false) {
    const hoy = new Date(op.reloj ? op.reloj() : Date.now());
    const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    const medicos = ['medico1@demo.es', 'medico2@demo.es', 'medico3@demo.es', 'sa@demo.es'];
    const enf = ['enfermera1@demo.es', 'enfermero2@demo.es', 'admin@demo.es'];
    for (let i = 0; i < 62; i++) {
      const d = new Date(inicioMes.getFullYear(), inicioMes.getMonth(), inicioMes.getDate() + i);
      const f = fechaLocal(d);
      const crear = (email, nombreTipo) => {
        const r = env.llamar('guardias.crear', { userId: usuarios[email].id, fecha: f, tipoId: tipo(nombreTipo).id }, tokens['sa@demo.es']);
        if (!r.ok) throw new Error(JSON.stringify(r));
      };
      crear(medicos[i % medicos.length], 'Guardia 24 h');
      if (i % 2 === 0) crear(enf[(i / 2) % enf.length], 'Día 12 h');
      if (i % 3 === 0) crear(i % 2 ? 'celador1@demo.es' : 'tes1@demo.es', 'Noche 12 h');
    }
  }
  env.correos.length = 0;
  return Object.assign(env, { tokens, usuarios, tipos, tipo, pw, PASSWORD_DEMO, login, fechaLocal });
}

module.exports = { crearEntornoDemo, PASSWORD_DEMO, fechaLocal };
