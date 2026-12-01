// Pantallas públicas: inicio de sesión, recuperación y nueva contraseña.
import { llamar } from '../api.js';
import { h, icono, campo, conCarga, mensajeError, aviso } from '../ui.js';
import { derivarPassword, validarPassword, LONGITUD_MINIMA } from '../crypto.js';

function tarjeta(ctx, titulo, subtitulo, ...contenido) {
  return h('div', { class: 'tarjeta-acceso' },
    h('div', { class: 'acceso-marca' },
      h('span', { class: 'marca-logo grande' }, icono('cruz')),
      h('div', {},
        h('strong', { text: ctx.estado.centro }),
        h('small', { text: 'Gestor de guardias' }))),
    h('h1', { text: titulo }),
    subtitulo ? h('p', { class: 'texto-suave', text: subtitulo }) : null,
    ...contenido);
}

function campoPassword(etiqueta, autocompletar, ayuda) {
  const input = h('input', { type: 'password', required: true, autocomplete: autocompletar, minlength: autocompletar === 'new-password' ? LONGITUD_MINIMA : null, maxlength: 200 });
  const ver = h('button', {
    type: 'button', class: 'boton-icono ver-password', 'aria-label': 'Mostrar contraseña', 'aria-pressed': 'false',
    on: {
      click: () => {
        const visible = input.type === 'text';
        input.type = visible ? 'password' : 'text';
        ver.setAttribute('aria-pressed', String(!visible));
        ver.setAttribute('aria-label', visible ? 'Mostrar contraseña' : 'Ocultar contraseña');
      }
    }
  }, icono('ojo'));
  const c = campo(etiqueta, input, ayuda);
  const envoltura = h('div', { class: 'con-boton' });
  c.replaceChild(envoltura, input);
  envoltura.append(input, ver);
  return { nodo: c, input };
}

export function login(cont, ctx) {
  const ident = h('input', { type: 'text', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: false, maxlength: 254, inputmode: 'email' });
  const pw = campoPassword('Contraseña', 'current-password');
  const boton = h('button', { type: 'submit', class: 'boton boton-bloque', text: 'Entrar' });
  const form = h('form', { class: 'formulario', novalidate: true },
    campo('Correo electrónico o nº de colegiado', ident),
    pw.nodo,
    boton,
    h('p', { class: 'centrado' }, h('a', { href: '#/recuperar', text: '¿Has olvidado tu contraseña?' })));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    mensajeError(form, null);
    if (!ident.value.trim() || !pw.input.value) return mensajeError(form, 'Introduce tu identificador y tu contraseña.');
    conCarga(boton, async () => {
      boton.textContent = 'Comprobando…';
      try {
        const password = await derivarPassword(pw.input.value);
        const r = await llamar('auth.login', { identificador: ident.value.trim(), password });
        pw.input.value = '';
        ctx.iniciarSesion(r.token, r.usuario);
      } catch (err) {
        mensajeError(form, err.message);
        pw.input.select();
      }
    });
  });

  cont.append(tarjeta(ctx, 'Iniciar sesión', 'Consulta tus guardias y gestiona tus cambios.', form));
  ident.focus();
}

export function recuperar(cont, ctx) {
  const ident = h('input', { type: 'text', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: false, maxlength: 254 });
  const boton = h('button', { type: 'submit', class: 'boton boton-bloque', text: 'Enviar enlace' });
  const form = h('form', { class: 'formulario', novalidate: true },
    campo('Correo electrónico o nº de colegiado', ident),
    boton,
    h('p', { class: 'centrado' }, h('a', { href: '#/login', text: 'Volver a iniciar sesión' })));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    mensajeError(form, null);
    if (!ident.value.trim()) return mensajeError(form, 'Introduce tu correo o número de colegiado.');
    conCarga(boton, async () => {
      try {
        const r = await llamar('auth.solicitarRecuperacion', { identificador: ident.value.trim() });
        form.replaceWith(h('div', { class: 'confirmacion' },
          icono('correo', 'icono grande'),
          h('p', { text: r.mensaje }),
          h('p', { class: 'texto-suave', text: 'Revisa también la carpeta de correo no deseado.' }),
          h('a', { href: '#/login', class: 'boton boton-secundario boton-bloque', text: 'Volver' })));
      } catch (err) {
        mensajeError(form, err.message);
      }
    });
  });

  cont.append(tarjeta(ctx, 'Recuperar contraseña', 'Te enviaremos un enlace a tu correo para elegir una contraseña nueva.', form));
  ident.focus();
}

export function restablecer(cont, ctx) {
  const token = ctx.params.get('token') || '';
  const esNuevo = ctx.params.get('nuevo') === '1';
  // Retira el token de la barra de direcciones/historial lo antes posible
  history.replaceState(null, '', location.pathname + location.search + '#/restablecer');

  if (!/^[0-9a-f]{64}$/.test(token)) {
    cont.append(tarjeta(ctx, 'Enlace no válido', 'El enlace está incompleto o ya se ha utilizado. Solicita uno nuevo.',
      h('a', { href: '#/recuperar', class: 'boton boton-bloque', text: 'Solicitar nuevo enlace' })));
    return;
  }

  const pw1 = campoPassword('Nueva contraseña', 'new-password', `Mínimo ${LONGITUD_MINIMA} caracteres. Una frase fácil de recordar es una buena opción.`);
  const pw2 = campoPassword('Repite la contraseña', 'new-password');
  const boton = h('button', { type: 'submit', class: 'boton boton-bloque', text: esNuevo ? 'Activar cuenta' : 'Guardar contraseña' });
  const form = h('form', { class: 'formulario', novalidate: true }, pw1.nodo, pw2.nodo, boton);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    mensajeError(form, null);
    const error = validarPassword(pw1.input.value, pw2.input.value);
    if (error) return mensajeError(form, error);
    conCarga(boton, async () => {
      try {
        const password = await derivarPassword(pw1.input.value);
        const r = await llamar('auth.restablecer', { token, password });
        aviso(r.mensaje, 'ok');
        if (ctx.estado.usuario) await ctx.cerrarSesion();
        else ctx.navegar('/login');
      } catch (err) {
        mensajeError(form, err.message);
      }
    });
  });

  cont.append(tarjeta(ctx, esNuevo ? 'Activa tu cuenta' : 'Nueva contraseña',
    esNuevo ? 'Elige la contraseña con la que entrarás en la aplicación.' : 'Elige una contraseña nueva para tu cuenta.', form));
  pw1.input.focus();
}
