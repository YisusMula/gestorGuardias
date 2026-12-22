// Gestión de personal (administración).
import { llamar } from '../api.js';
import { h, icono, modal, confirmar, campo, selector, conCarga, mensajeError, aviso, fechaHoraDeIso } from '../ui.js';

const ROLES = { usuario: 'Profesional', admin: 'Administración', sa: 'Superadministrador' };

export async function render(cont, ctx) {
  const yo = ctx.estado.usuario;
  const esSa = yo.rol === 'sa';
  let personal = [];
  const buscador = h('input', { type: 'search', placeholder: 'Buscar por nombre, correo o colegiado', 'aria-label': 'Buscar personal' });
  const selCat = selector([{ valor: '', texto: 'Todas las categorías' }, ...ctx.estado.datos.categorias.map((c) => ({ valor: c, texto: c }))], '', { 'aria-label': 'Filtrar por categoría' });
  const verInactivos = h('input', { type: 'checkbox' });
  const lista = h('div', { class: 'tabla-envoltura' });

  cont.append(
    h('div', { class: 'titulo-pagina' },
      h('div', {},
        h('h1', { text: 'Personal' }),
        h('p', { class: 'texto-suave', text: 'Al dar de alta a una persona recibirá un correo para elegir su contraseña.' })),
      h('button', { class: 'boton', type: 'button', on: { click: () => editar(null) } }, icono('mas'), ' Añadir persona')),
    h('div', { class: 'barra-herramientas' },
      h('div', { class: 'buscador' }, icono('buscar'), buscador), selCat,
      h('label', { class: 'casilla' }, verInactivos, ' Mostrar desactivados')),
    lista);

  buscador.addEventListener('input', pintar);
  selCat.addEventListener('change', pintar);
  verInactivos.addEventListener('change', pintar);

  async function cargar() {
    try {
      personal = await llamar('usuarios.listar');
      pintar();
    } catch (e) { lista.replaceChildren(h('p', { class: 'error-formulario', text: e.message })); }
  }

  function puedeEditar(u) {
    return esSa || u.rol === 'usuario';
  }

  function pintar() {
    const q = buscador.value.trim().toLowerCase();
    const filas = personal.filter((u) =>
      (verInactivos.checked || u.activo) &&
      (!selCat.value || u.categoria === selCat.value) &&
      (!q || `${u.nombre} ${u.apellidos} ${u.email} ${u.colegiado}`.toLowerCase().includes(q)));
    if (!filas.length) { lista.replaceChildren(h('p', { class: 'texto-suave vacio', text: 'No hay resultados.' })); return; }
    lista.replaceChildren(h('table', { class: 'tabla' },
      h('thead', {}, h('tr', {}, ['Nombre', 'Categoría', 'Tipo / centro', 'Correo', 'Colegiado', 'Rol', 'Estado', ''].map((t) => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, filas.map((u) => h('tr', { class: u.activo ? '' : 'fila-inactiva' },
        h('td', { 'data-etiqueta': 'Nombre' }, h('strong', { text: `${u.apellidos ? u.apellidos + ', ' : ''}${u.nombre}` })),
        h('td', { 'data-etiqueta': 'Categoría', text: u.categoria }),
        h('td', { 'data-etiqueta': 'Tipo / centro' }, h('span', { text: (ctx.estado.datos.tiposPersonal || {})[u.tipoPersonal] || u.tipoPersonal }),
          u.centro ? h('small', { class: 'texto-suave bloque', text: u.centro }) : null),
        h('td', { 'data-etiqueta': 'Correo', class: 'celda-correo', text: u.email }),
        h('td', { 'data-etiqueta': 'Colegiado', text: u.colegiado || '—' }),
        h('td', { 'data-etiqueta': 'Rol', text: ROLES[u.rol] || u.rol }),
        h('td', { 'data-etiqueta': 'Estado' }, !u.activo
          ? h('span', { class: 'etiqueta etiqueta-neutra', text: 'Desactivado' })
          : u.pendienteActivar ? h('span', { class: 'etiqueta etiqueta-aviso', text: 'Sin activar' })
            : h('span', { class: 'etiqueta etiqueta-ok', text: 'Activo', title: u.ultimoAcceso ? 'Último acceso: ' + fechaHoraDeIso(u.ultimoAcceso) : '' })),
        h('td', { class: 'celda-acciones' }, puedeEditar(u)
          ? h('button', { type: 'button', class: 'boton boton-secundario boton-pequeno', text: 'Editar', on: { click: () => editar(u) } })
          : null))))));
  }

  function editar(u) {
    const email = h('input', { type: 'email', required: true, maxlength: 254, value: u ? u.email : '', autocomplete: 'off' });
    const nombre = h('input', { type: 'text', required: true, maxlength: 60, value: u ? u.nombre : '' });
    const apellidos = h('input', { type: 'text', maxlength: 100, value: u ? u.apellidos : '' });
    const colegiado = h('input', { type: 'text', maxlength: 20, value: u ? u.colegiado : '', inputmode: 'numeric', autocomplete: 'off' });
    const categoria = selector(ctx.estado.datos.categorias.map((c) => ({ valor: c, texto: c })), u ? u.categoria : ctx.estado.datos.categorias[0]);
    const rolesDisponibles = esSa ? Object.keys(ROLES) : ['usuario'];
    const rol = selector(rolesDisponibles.map((r) => ({ valor: r, texto: ROLES[r] })), u ? u.rol : 'usuario', { disabled: !esSa || (u && u.id === yo.id) });
    const activo = h('input', { type: 'checkbox', checked: u ? u.activo : true, disabled: u && u.id === yo.id });
    const tiposPersonal = ctx.estado.datos.tiposPersonal || {};
    const tipoPersonal = selector(Object.entries(tiposPersonal).map(([valor, texto]) => ({ valor, texto })), u ? u.tipoPersonal : 'eap');
    const centros = ctx.estado.datos.centros || [];
    const centro = centros.length
      ? selector([{ valor: '', texto: 'Sin asignar' }, ...centros.map((c) => ({ valor: c, texto: c }))], u ? u.centro : '')
      : h('input', { type: 'text', maxlength: 60, value: u ? u.centro : '', placeholder: 'Ej.: Centro de Salud …' });

    const form = h('form', { class: 'formulario rejilla-formulario', novalidate: true },
      campo('Nombre', nombre), campo('Apellidos', apellidos),
      campo('Correo electrónico', email, 'Se usa para iniciar sesión y recuperar la contraseña.'),
      campo('Nº de colegiado', colegiado, 'Opcional. Permite iniciar sesión con él.'),
      campo('Categoría', categoria), campo('Rol', rol),
      campo('Tipo de personal', tipoPersonal, 'Determina los límites de horas: EAP 425 h/año (ampliable), contrato de AC 2.297 h/año y 136–210 h/mes, residentes supervisados.'),
      campo('Centro (EAP / Zona Básica)', centro, 'Se usa para evitar que coincidan de guardia dos profesionales del mismo EAP y categoría.'),
      u ? h('label', { class: 'casilla campo-ancho' }, activo, ' Cuenta activa (si la desactivas, no podrá entrar y se anularán sus cambios pendientes)') : null);
    form.addEventListener('submit', (e) => e.preventDefault());

    const acciones = [{ texto: 'Cancelar', clase: 'boton boton-secundario', onClick: () => m.cerrar() }];
    if (u && u.activo) {
      acciones.unshift({ texto: u.pendienteActivar ? 'Reenviar invitación' : 'Enviar enlace de contraseña', clase: 'boton boton-secundario', onClick: (e) => conCarga(e.currentTarget, async () => {
        try { const r = await llamar('usuarios.reenviarInvitacion', { id: u.id }); aviso(r.mensaje); } catch (er) { mensajeError(form, er.message); }
      }) });
    }
    acciones.push({ texto: u ? 'Guardar' : 'Dar de alta', clase: 'boton', onClick: (e) => {
      mensajeError(form, null);
      if (!nombre.value.trim() || !email.value.trim()) return mensajeError(form, 'Nombre y correo son obligatorios.');
      conCarga(e.currentTarget, async () => {
        const datos = {
          email: email.value, nombre: nombre.value, apellidos: apellidos.value, colegiado: colegiado.value,
          categoria: categoria.value, rol: rol.value, tipoPersonal: tipoPersonal.value, centro: centro.value
        };
        try {
          if (u) {
            if (u.activo && !activo.checked && !await confirmar('Desactivar cuenta', `${u.nombre} no podrá iniciar sesión. Sus guardias seguirán en el calendario hasta que las reasignes.`, 'Desactivar', true)) return;
            await llamar('usuarios.actualizar', { id: u.id, ...datos, activo: activo.checked });
            aviso('Datos guardados.');
          } else {
            const r = await llamar('usuarios.crear', datos);
            if (r.correoEnviado) aviso('Persona dada de alta. Se le ha enviado un correo de invitación.');
            else aviso('Persona dada de alta, pero no se ha podido enviar el correo. Usa «Reenviar invitación» más tarde.', 'error');
          }
          m.cerrar();
          cargar();
        } catch (er) { mensajeError(form, er.message); }
      });
    } });
    const m = modal({ titulo: u ? 'Editar persona' : 'Añadir persona', contenido: form, acciones, ancho: 'ancho' });
  }

  await cargar();
}
