// Cómputo horario y libranzas (Instrucción 1-2027, Cap. III y IV).
import { llamar } from '../api.js';
import { h, selector } from '../ui.js';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export async function render(cont, ctx) {
  const admin = ctx.esAdmin();
  const tipos = ctx.estado.datos.tiposPersonal || {};
  const anioActual = new Date().getFullYear();
  const selAnio = selector([anioActual - 1, anioActual, anioActual + 1].map((a) => ({ valor: String(a), texto: String(a) })), String(anioActual), { 'aria-label': 'Año' });
  const selCat = admin ? selector([{ valor: '', texto: 'Todas las categorías' }, ...ctx.estado.datos.categorias.map((c) => ({ valor: c, texto: c }))], '', { 'aria-label': 'Categoría' }) : null;
  const zona = h('div', {}, h('p', { class: 'texto-suave', text: 'Cargando…' }));
  let datos = null;

  cont.append(
    h('div', { class: 'titulo-pagina' }, h('div', {},
      h('h1', { text: admin ? 'Cómputo de horas y libranzas' : 'Mi cómputo' }),
      h('p', { class: 'texto-suave', text: 'Horas de Atención Continuada por año natural, con los límites de la Instrucción 1-2027 y las libranzas generadas.' }))),
    h('div', { class: 'barra-herramientas' }, selAnio, selCat),
    zona);

  selAnio.addEventListener('change', cargar);
  if (selCat) selCat.addEventListener('change', pintar);

  async function cargar() {
    zona.replaceChildren(h('p', { class: 'texto-suave', text: 'Cargando…' }));
    try {
      datos = await llamar('computo.resumen', { anio: selAnio.value });
      pintar();
    } catch (e) { zona.replaceChildren(h('p', { class: 'error-formulario', text: e.message })); }
  }

  function barra(p) {
    if (!p.limite) return h('span', { class: 'texto-suave', text: `${p.horas} h (sin límite)` });
    const pct = Math.min(100, Math.round(p.horas / p.limite * 100));
    return h('div', { class: 'medidor' + (pct >= 100 ? ' lleno' : pct >= 85 ? ' alto' : '') },
      h('span', { class: 'medidor-texto', text: `${p.horas} / ${p.limite} h` }),
      h('span', { class: 'barra-progreso', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': `${pct}% del límite` },
        h('span', { style: { width: pct + '%' } })));
  }

  function etiquetas(p) {
    return [
      p.exento ? h('span', { class: 'etiqueta etiqueta-neutra', text: 'Exento' }) : null,
      p.ampliacion ? h('span', { class: 'etiqueta etiqueta-info', text: 'Ampliación' }) : null,
      ...p.avisos.map((a) => h('span', { class: 'etiqueta etiqueta-aviso', text: a }))
    ];
  }

  function pintar() {
    const R = datos.reglas;
    const personas = datos.personas.filter((p) => !selCat || !selCat.value || p.categoria === selCat.value);
    const nota = h('p', { class: 'texto-suave pequeno', text:
      `Libranzas: hasta ${R.guardiasTrimestreLibranza} guardias con libranza por trimestre y hasta ${R.festivosLibranzaAnual} domingos o festivos al año con libranza adicional, que se disfrutan al terminar cada trimestre (las del 4.º trimestre, hasta el 15 de enero). Contratos de AC: entre ${R.acMinMes} y ${R.acMaxMes} h al mes.` });

    if (!admin) {
      const p = personas[0];
      if (!p) { zona.replaceChildren(h('p', { class: 'texto-suave', text: 'Sin datos.' })); return; }
      zona.replaceChildren(
        h('div', { class: 'rejilla-2' },
          h('section', { class: 'tarjeta' },
            h('h2', { text: `Horas ${datos.anio}` }), barra(p),
            h('p', { class: 'texto-suave', text: `${tipos[p.tipoPersonal] || ''} · ${p.guardias} guardias` }),
            h('div', { class: 'etiquetas' }, etiquetas(p))),
          h('section', { class: 'tarjeta' },
            h('h2', { text: 'Libranzas' }),
            h('dl', { class: 'detalle' },
              p.trimestres.map((t, i) => [h('dt', { text: `${i + 1}.º trimestre` }), h('dd', { text: `${t.guardias} guardias · ${t.horas} h · ${t.conLibranza} con libranza` })]),
              h('dt', { text: 'Domingos y festivos' }), h('dd', { text: `${p.domingosFestivos} (${p.festivosConLibranza} con libranza adicional)` })))),
        p.tipoPersonal === 'ac' ? h('section', { class: 'tarjeta' }, h('h2', { text: 'Horas por mes' }), meses(p, R)) : null,
        nota);
      return;
    }

    if (!personas.length) { zona.replaceChildren(h('p', { class: 'texto-suave vacio', text: 'No hay personal en esta selección.' })); return; }
    zona.replaceChildren(
      h('div', { class: 'tabla-envoltura' }, h('table', { class: 'tabla tabla-computo' },
        h('thead', {}, h('tr', {}, ['Profesional', 'Tipo', 'Horas / límite', 'Guardias', 'T1', 'T2', 'T3', 'T4', 'Dom./fest.', 'Avisos']
          .map((t) => h('th', { scope: 'col', text: t })))),
        h('tbody', {}, personas.map((p) => h('tr', {},
          h('td', { 'data-etiqueta': 'Profesional' }, h('strong', { text: p.nombre }), h('small', { class: 'texto-suave bloque', text: `${p.categoria}${p.centro ? ' · ' + p.centro : ''}` })),
          h('td', { 'data-etiqueta': 'Tipo', text: tipos[p.tipoPersonal] || p.tipoPersonal }),
          h('td', { 'data-etiqueta': 'Horas / límite' }, barra(p)),
          h('td', { 'data-etiqueta': 'Guardias', class: 'num', text: p.guardias }),
          p.trimestres.map((t, i) => h('td', { 'data-etiqueta': `T${i + 1} (guardias · con libranza)`, class: 'num', title: `${t.horas} h`, text: `${t.guardias} · ${t.conLibranza}` })),
          h('td', { 'data-etiqueta': 'Domingos/festivos', class: 'num', text: `${p.domingosFestivos} · ${p.festivosConLibranza}` }),
          h('td', { 'data-etiqueta': 'Avisos' }, h('div', { class: 'etiquetas' }, etiquetas(p)))))))),
      h('p', { class: 'texto-suave pequeno', text: 'T1–T4: guardias del trimestre · de ellas con libranza. Dom./fest.: guardias en domingo o festivo · con libranza adicional.' }),
      nota);
  }

  function meses(p, R) {
    return h('div', { class: 'meses' }, p.meses.map((horas, i) => h('div', {
      class: 'mes' + (horas > R.acMaxMes ? ' mes-alto' : horas > 0 && horas < R.acMinMes ? ' mes-bajo' : '')
    }, h('span', { text: MESES[i] }), h('strong', { text: `${horas} h` }))));
  }

  await cargar();
}
