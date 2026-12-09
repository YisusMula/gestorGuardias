// Lectura de cuadrantes en PDF dentro del navegador con pdf.js (Mozilla, Apache-2.0).
// El archivo se procesa en este dispositivo: no se envía a ningún servidor ni a ninguna API.
//
// Formatos reconocidos (por página):
//   - matriz:     personas en filas, días del mes en columnas (1…31) y una marca en las celdas de guardia.
//   - calendario: cuadrícula mensual con el número del día y los nombres dentro de cada casilla.
//   - lista:      cada fila tiene una fecha (o «lunes 3») y las personas de guardia ese día.
import { normalizar, resolverPersona, interpretarFecha, detectarMesAnio, fechaIso, sumarMes } from './importacion.js';

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PAGINAS = 60;
const RE_NO_PERSONA = /\b(fdo|firma|firmado|jefe|jefa|coordinador|coordinadora|director|directora|responsable|telefono|tlf|leyenda|total|totales)\b/;
const RE_DIA_SEMANA = /^(lunes|martes|miercoles|jueves|viernes|sabado|domingo|lun|mar|mie|jue|vie|sab|dom|[lmxjvsd])$/;

let biblioteca = null;
function cargarPdfjs() {
  if (!biblioteca) {
    biblioteca = import('../vendor/pdfjs/pdf.min.js').then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
      return m;
    });
    biblioteca.catch(() => { biblioteca = null; });
  }
  return biblioteca;
}

/** Extrae los textos con su posición. Devuelve [{ numero, items: [{texto, x, y, ancho, alto}] }]. */
export async function extraerPaginas(archivo) {
  if (archivo.size > MAX_BYTES) throw new Error('El PDF es demasiado grande (máximo 15 MB).');
  const pdfjs = await cargarPdfjs();
  const tarea = pdfjs.getDocument({
    data: new Uint8Array(await archivo.arrayBuffer()),
    isEvalSupported: false, // nunca ejecutar código generado a partir del PDF
    disableFontFace: true,
    enableXfa: false,
    verbosity: 0
  });
  let doc;
  try {
    doc = await tarea.promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new Error('El PDF está protegido con contraseña. Quítasela o usa la opción del chat de IA.');
    throw new Error('No se ha podido leer el PDF. Comprueba que el archivo no está dañado.');
  }
  try {
    if (doc.numPages > MAX_PAGINAS) throw new Error(`El PDF tiene demasiadas páginas (máximo ${MAX_PAGINAS}).`);
    const paginas = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const contenido = await pagina.getTextContent();
      const items = [];
      for (const it of contenido.items) {
        if (!it.str || !it.str.trim()) continue;
        const [a, b, , d, x, y] = it.transform;
        items.push({ texto: it.str, x, y, ancho: it.width || 0, alto: Math.abs(d) || Math.hypot(a, b) || 8, giro: Math.round(Math.atan2(b, a) / (Math.PI / 2)) });
      }
      paginas.push({ numero: n, items: enderezar(items) });
    }
    return paginas;
  } finally {
    doc.destroy();
  }
}

/** Si casi todo el texto está girado (página apaisada), gira las coordenadas para leerlo en horizontal. */
function enderezar(items) {
  const cuenta = {};
  items.forEach((it) => { cuenta[it.giro] = (cuenta[it.giro] || 0) + 1; });
  const giro = Number(Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0] || 0);
  if (!giro) return items;
  return items.map((it) => {
    let { x, y } = it;
    if (giro === 1) [x, y] = [y, -x];
    else if (giro === -1 || giro === 3) [x, y] = [-y, x];
    else if (giro === 2 || giro === -2) [x, y] = [-x, -y];
    return { ...it, x, y };
  });
}

// ---------- reconstrucción de líneas ----------

function agruparLineas(items) {
  const orden = [...items].sort((p, q) => q.y - p.y || p.x - q.x);
  const lineas = [];
  for (const it of orden) {
    const ultima = lineas[lineas.length - 1];
    const tolerancia = Math.max(1.5, Math.min(it.alto, ultima ? ultima.alto : it.alto) * 0.4);
    if (ultima && Math.abs(ultima.y - it.y) <= tolerancia) ultima.items.push(it);
    else lineas.push({ y: it.y, alto: it.alto, items: [it] });
  }
  for (const l of lineas) {
    l.items.sort((p, q) => p.x - q.x);
    l.items = unirPegados(l.items);
    prepararLinea(l);
  }
  return lineas;
}

/** Texto normalizado de la línea y posición de cada texto dentro de él (para localizar nombres). */
function prepararLinea(l) {
  l.norm = '';
  l.trozos = [];
  for (const it of l.items) {
    const n = normalizar(it.texto);
    if (!n) continue;
    if (l.norm) l.norm += ' ';
    const ini = l.norm.length;
    l.norm += n;
    l.trozos.push({ ini, fin: l.norm.length, it });
  }
  l.texto = l.items.map((i) => i.texto.trim()).join(' ');
  return l;
}

/** Algunos generadores de PDF escriben letra a letra: une los textos que están pegados. */
function unirPegados(items) {
  const res = [];
  for (const it of items) {
    const prev = res[res.length - 1];
    const hueco = prev ? it.x - (prev.x + prev.ancho) : Infinity;
    if (prev && prev.ancho > 0 && hueco < it.alto * 0.12 && hueco > -it.alto * 0.5 && !/\s$/.test(prev.texto) && !/^\s/.test(it.texto)) {
      prev.texto += it.texto;
      prev.ancho = it.x + it.ancho - prev.x;
    } else {
      res.push({ ...it });
    }
  }
  return res;
}

/** Divide un texto en palabras con su posición horizontal aproximada (centro). */
function trocear(it) {
  const partes = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(it.texto))) {
    const centro = it.x + ((m.index + m[0].length / 2) / Math.max(1, it.texto.length)) * (it.ancho || 0);
    partes.push({ texto: m[0], x: centro });
  }
  return partes;
}

/** Busca nombres del personal dentro de una línea. Devuelve [{ userId, x0, x1, xc, y, texto }]. */
function buscarNombres(linea, indice) {
  const usados = [];
  const hallados = [];
  for (const { frase, userId } of indice.frases) {
    let desde = 0;
    for (;;) {
      const pos = linea.norm.indexOf(frase, desde);
      if (pos < 0) break;
      desde = pos + 1;
      const fin = pos + frase.length;
      if ((pos > 0 && linea.norm[pos - 1] !== ' ') || (fin < linea.norm.length && linea.norm[fin] !== ' ')) continue;
      if (usados.some(([a, b]) => pos < b && a < fin)) continue;
      usados.push([pos, fin]);
      const trozos = linea.trozos.filter((t) => t.ini < fin && pos < t.fin);
      // posición aproximada dentro del texto (por si un mismo texto contiene varias celdas)
      const primero = trozos[0], ultimo = trozos[trozos.length - 1];
      const xEn = (t, offset) => t.it.x + ((offset - t.ini) / Math.max(1, t.fin - t.ini)) * t.it.ancho;
      const x0 = xEn(primero, Math.max(pos, primero.ini));
      const x1 = xEn(ultimo, Math.min(fin, ultimo.fin));
      hallados.push({ userId, x0, x1, xc: (x0 + x1) / 2, y: linea.y, texto: trozos.map((t) => t.it.texto.trim()).join(' ') });
    }
  }
  return hallados.sort((a, b) => a.x0 - b.x0);
}

function mediana(valores) {
  const v = [...valores].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
}

// ---------- formato «matriz»: personas × días ----------

function cabeceraMatriz(linea) {
  const nums = [];
  for (const it of linea.items) {
    for (const p of trocear(it)) if (/^\d{1,2}$/.test(p.texto)) nums.push({ dia: Number(p.texto), x: p.x });
  }
  if (nums.length < 14) return null;
  nums.sort((a, b) => a.x - b.x);
  let mesRel = 0;
  const cols = [];
  for (let i = 0; i < nums.length; i++) {
    const n = nums[i];
    if (i) {
      const ant = nums[i - 1].dia;
      if (n.dia === 1 && ant >= 28) mesRel++;
      else if (n.dia !== ant + 1) return null;
    }
    if (n.dia < 1 || n.dia > 31) return null;
    cols.push({ dia: n.dia, x: n.x, mesRel });
  }
  if (mesRel > 1) return null;
  const paso = mediana(cols.slice(1).map((c, i) => c.x - cols[i].x));
  return paso > 0 ? { y: linea.y, cols, paso } : null;
}

function analizarMatriz(lineas, cabeceras, ctx, mes) {
  const filas = [];
  cabeceras.forEach((cab, k) => {
    const yFin = k + 1 < cabeceras.length ? cabeceras[k + 1].y : -Infinity;
    const xIni = cab.cols[0].x - cab.paso / 2;
    const xFin = cab.cols[cab.cols.length - 1].x + cab.paso / 2;
    for (const l of lineas) {
      if (!(l.y < cab.y - 1 && l.y > yFin)) continue;
      const etiquetaItems = l.items.filter((it) => it.x + Math.min(it.ancho, cab.paso) / 2 < xIni);
      const etiqueta = etiquetaItems.map((it) => it.texto.trim()).join(' ').trim();
      const etiquetaNorm = normalizar(etiqueta);
      if (!etiquetaNorm || !/[a-z]/.test(etiquetaNorm) || RE_NO_PERSONA.test(etiquetaNorm)) continue;
      if (etiquetaNorm.split(' ').every((t) => RE_DIA_SEMANA.test(t))) continue; // fila de iniciales L M X J…
      const marcas = [];
      for (const it of l.items) {
        if (etiquetaItems.includes(it)) continue;
        for (const p of trocear(it)) {
          if (p.x < xIni || p.x > xFin) continue;
          let mejor = null;
          for (const c of cab.cols) if (!mejor || Math.abs(c.x - p.x) < Math.abs(mejor.x - p.x)) mejor = c;
          if (mejor && Math.abs(mejor.x - p.x) <= cab.paso * 0.6) marcas.push({ col: mejor, marca: p.texto });
        }
      }
      if (!marcas.length) continue;
      const nombres = buscarNombres(prepararLinea({ y: l.y, items: etiquetaItems }), ctx.indice);
      const persona = nombres.length === 1 ? { userId: nombres[0].userId } : resolverPersona(ctx.indice, etiqueta);
      for (const m of marcas) {
        const { anio, mes: mm } = sumarMes(mes, m.col.mesRel);
        filas.push({ fecha: fechaIso(anio, mm, m.col.dia), etiqueta, userId: persona.userId || null, marca: m.marca.toUpperCase(), ref: `Pág. ${ctx.pagina} · ${etiqueta}` });
      }
    }
  });
  return filas;
}

// ---------- formato «calendario»: cuadrícula mensual ----------

function detectarCalendario(lineas) {
  const nums = [];
  for (const l of lineas) {
    for (const it of l.items) {
      const t = it.texto.trim();
      if (/^\d{1,2}$/.test(t) && +t >= 1 && +t <= 31) nums.push({ dia: +t, x: it.x, y: l.y });
    }
  }
  if (nums.length < 20) return null;
  const grupos = [];
  for (const n of [...nums].sort((a, b) => a.x - b.x)) {
    const g = grupos[grupos.length - 1];
    if (g && n.x - g.ultimo <= 12) { g.nums.push(n); g.ultimo = n.x; } else grupos.push({ nums: [n], ultimo: n.x });
  }
  const cols = grupos.filter((g) => g.nums.length >= 3);
  if (cols.length < 5 || cols.length > 7) return null;
  for (const g of cols) {
    g.nums.sort((a, b) => b.y - a.y);
    g.x = mediana(g.nums.map((n) => n.x));
    // de arriba abajo los días crecen; se admiten días del mes anterior arriba y del siguiente abajo
    g.nums.forEach((n, i) => {
      const sig = g.nums[i + 1], ant = g.nums[i - 1];
      n.mesRel = 0;
      if (i === 0 && sig && n.dia > sig.dia) n.mesRel = -1;
      else if (ant && n.dia < ant.dia && i === g.nums.length - 1) n.mesRel = 1;
      else if (ant && n.dia <= ant.dia && !(i === 1 && ant.mesRel === -1)) n.invalido = true;
    });
    if (g.nums.some((n) => n.invalido)) return null;
  }
  cols.sort((a, b) => a.x - b.x);
  const altoCelda = mediana(cols.flatMap((g) => g.nums.slice(1).map((n, i) => g.nums[i].y - n.y)));
  // centros de columna a partir de la fila de días de la semana, si existe
  let centros = null;
  for (const l of lineas) {
    const dias = l.items.filter((it) => RE_DIA_SEMANA.test(normalizar(it.texto)));
    if (dias.length >= Math.min(5, cols.length)) { centros = dias.map((it) => it.x + it.ancho / 2).sort((a, b) => a - b); break; }
  }
  return { cols, altoCelda, centros: centros && centros.length === cols.length ? centros : null };
}

function analizarCalendario(lineas, cal, ctx, mes) {
  const filas = [];
  for (const l of lineas) {
    if (RE_NO_PERSONA.test(l.norm)) continue;
    for (const n of buscarNombres(l, ctx.indice)) {
      let idx;
      if (cal.centros) {
        idx = cal.centros.reduce((mejor, c, i) => (Math.abs(c - n.xc) < Math.abs(cal.centros[mejor] - n.xc) ? i : mejor), 0);
      } else {
        // sin cabecera: se supone el número del día arriba a la izquierda de su casilla
        idx = 0;
        cal.cols.forEach((g, i) => { if (g.x <= n.x0 + 4) idx = i; });
      }
      const candidatos = cal.cols[idx].nums.filter((d) => d.y - n.y >= -2 && d.y - n.y <= cal.altoCelda * 1.1 + 2);
      if (!candidatos.length) continue;
      const dia = candidatos.reduce((a, b) => (b.y - n.y < a.y - n.y ? b : a));
      const { anio, mes: mm } = sumarMes(mes, dia.mesRel);
      filas.push({ fecha: fechaIso(anio, mm, dia.dia), etiqueta: n.texto, userId: n.userId, marca: null, ref: `Pág. ${ctx.pagina} · día ${dia.dia}` });
    }
  }
  return filas;
}

// ---------- formato «lista»: una fecha por fila ----------

function fechaEnLinea(l, mes) {
  const completa = interpretarFecha(l.texto, null);
  if (completa) return completa;
  const conMes = /\b\d{1,2}(?:\s+de)?[\s./-]+[a-z]{3,}/i.test(l.texto) ? interpretarFecha(l.texto, mes) : null;
  if (conMes) return conMes;
  if (!mes) return null;
  // «lunes 3», «L 3», «3» al principio de la fila
  const p = (l.items[0] ? trocear(l.items[0]) : []).concat(l.items[1] ? trocear(l.items[1]) : []).map((x) => normalizar(x.texto));
  if (p[0] && /^\d{1,2}$/.test(p[0])) return fechaIso(mes.anio, mes.mes, p[0]);
  if (p[0] && RE_DIA_SEMANA.test(p[0]) && p[1] && /^\d{1,2}$/.test(p[1])) return fechaIso(mes.anio, mes.mes, p[1]);
  return null;
}

function analizarLista(lineas, ctx, mes, estado) {
  const filas = [];
  for (const l of lineas) {
    const f = fechaEnLinea(l, mes);
    if (f) estado.fecha = f;
    if (RE_NO_PERSONA.test(l.norm)) continue;
    const nombres = buscarNombres(l, ctx.indice);
    if (!nombres.length) continue;
    if (!estado.fecha) { estado.sinFecha += nombres.length; continue; }
    for (const n of nombres) filas.push({ fecha: estado.fecha, etiqueta: n.texto, userId: n.userId, marca: null, ref: `Pág. ${ctx.pagina} · ${l.texto.slice(0, 60)}` });
  }
  return filas;
}

// ---------- análisis completo ----------

/**
 * Convierte las páginas en filas crudas { fecha, etiqueta, userId, marca, ref }.
 * mesPorDefecto = {anio, mes} para cuadrantes que solo indican el día.
 */
export function analizarPaginas(paginas, indice, mesPorDefecto) {
  const filas = [];
  const resumenPaginas = [];
  let mesDetectado = null;
  let mesActual = null;
  const estadoLista = { fecha: null, sinFecha: 0 };
  let sinMes = false;
  for (const pagina of paginas) {
    const lineas = agruparLineas(pagina.items);
    const textoPagina = lineas.map((l) => l.texto).join(' ');
    const mesPagina = detectarMesAnio(textoPagina);
    if (mesPagina) { mesActual = mesPagina; if (!mesDetectado) mesDetectado = mesPagina; }
    const mes = mesActual || mesPorDefecto;
    const ctx = { indice, pagina: pagina.numero };
    const cabeceras = lineas.map(cabeceraMatriz).filter(Boolean);
    let formato, nuevas;
    if (cabeceras.length) {
      formato = 'matriz';
      nuevas = analizarMatriz(lineas, cabeceras, ctx, mes);
      if (!mesActual) sinMes = true;
    } else {
      const cal = detectarCalendario(lineas);
      if (cal) {
        formato = 'calendario';
        nuevas = analizarCalendario(lineas, cal, ctx, mes);
        if (!mesActual) sinMes = true;
      } else {
        formato = 'lista';
        nuevas = analizarLista(lineas, ctx, mesActual || mesPorDefecto, estadoLista);
      }
    }
    resumenPaginas.push({ numero: pagina.numero, formato, filas: nuevas.length, textos: pagina.items.length });
    filas.push(...nuevas);
  }
  const conTexto = paginas.some((p) => p.items.length > 5);
  return { filas, paginas: resumenPaginas, mesDetectado, sinMes, sinFecha: estadoLista.sinFecha, conTexto };
}
