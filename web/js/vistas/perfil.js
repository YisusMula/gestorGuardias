// Perfil propio: datos, cambio de contraseña e instalación como app.
import { llamar } from '../api.js';
import { h, icono, campo, conCarga, mensajeError, aviso } from '../ui.js';
import { derivarPassword, validarPassword, LONGITUD_MINIMA } from '../crypto.js';

const ROLES = { usuario: 'Profesional', admin: 'Administración', sa: 'Superadministrador' };

export function render(cont, ctx) {
  const u = ctx.estado.usuario;

  const actual = h('input', { type: 'password', autocomplete: 'current-password', required: true, maxlength: 200 });
  const nueva = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: LONGITUD_MINIMA, maxlength: 200 });
  const repetida = h('input', { type: 'password', autocomplete: 'new-password', required: true, maxlength: 200 });
  const boton = h('button', { type: 'submit', class: 'boton', text: 'Cambiar contraseña' });
  const form = h('form', { class: 'formulario', novalidate: true },
    h('input', { type: 'text', autocomplete: 'username', value: u.email, hidden: true, readonly: true, tabindex: '-1', 'aria-hidden': 'true' }),
    campo('Contraseña actual', actual),
    campo('Nueva contraseña', nueva, `Mínimo ${LONGITUD_MINIMA} caracteres.`),
    campo('Repite la nueva contraseña', repetida),
    boton);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    mensajeError(form, null);
    const err = validarPassword(nueva.value, repetida.value, [u.email, u.colegiado]);
    if (err) return mensajeError(form, err);
    conCarga(boton, async () => {
      try {
        const [a, n] = await Promise.all([derivarPassword(actual.value), derivarPassword(nueva.value)]);
        const r = await llamar('auth.cambiarPassword', { actual: a, nueva: n });
        form.reset();
        aviso(r.mensaje + ' Se han cerrado tus otras sesiones.');
      } catch (er) { mensajeError(form, er.message); }
    });
  });

  const fila = (k, v) => [h('dt', { text: k }), h('dd', { text: v || '—' })];
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

  cont.append(
    h('div', { class: 'titulo-pagina' }, h('div', {}, h('h1', { text: 'Mi perfil' }))),
    h('div', { class: 'rejilla-2' },
      h('section', { class: 'tarjeta' },
        h('h2', { text: 'Mis datos' }),
        h('dl', { class: 'detalle' },
          fila('Nombre', `${u.nombre} ${u.apellidos}`.trim()),
          fila('Correo', u.email),
          fila('Nº de colegiado', u.colegiado),
          fila('Categoría', u.categoria),
          fila('Rol', ROLES[u.rol] || u.rol)),
        h('p', { class: 'texto-suave pequeno', text: 'Si algún dato es incorrecto, pide a la administración que lo corrija.' })),
      h('section', { class: 'tarjeta' }, h('h2', { text: 'Cambiar contraseña' }), form),
      h('section', { class: 'tarjeta' },
        h('h2', { text: 'Instalar en el móvil' }),
        h('p', { text: esIOS
          ? 'En iPhone/iPad: abre esta web en Safari, pulsa el botón Compartir y elige «Añadir a pantalla de inicio».'
          : 'En Android: abre esta web en Chrome, pulsa el menú ⋮ y elige «Instalar aplicación» o «Añadir a pantalla de inicio».' }),
        h('p', { class: 'texto-suave pequeno', text: 'Así podrás abrirla como una aplicación y consultar tus últimas guardias aunque no tengas conexión.' })),
      h('section', { class: 'tarjeta' },
        h('h2', { text: 'Sesión' }),
        h('p', { class: 'texto-suave', text: 'Al cerrar sesión se borran de este dispositivo todos los datos guardados.' }),
        h('button', { type: 'button', class: 'boton boton-secundario', on: { click: () => ctx.cerrarSesion('Sesión cerrada.') } }, icono('salir'), ' Cerrar sesión'))));
}
