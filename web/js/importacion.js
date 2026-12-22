// Utilidades comunes para importar cuadrantes (PDF leído en el navegador o JSON de un chat de IA).
// Todo se procesa en el dispositivo: aquí no se envía nada a ningún servidor.

export const MAX_FILAS = 3000;

// Palabras que no ayudan a identificar a una persona
const IGNORAR = new Set(['dr', 'dra', 'd', 'dna', 'don', 'dona', 'sr', 'sra', 'enf', 'enfermera', 'enfermero', 'enfermeria',
  'medico', 'medica', 'medicina', 'celador', 'celadora', 'tes', 'mir', 'eir', 'de', 'del', 'la', 'las', 'los', 'y', 'e', 'i']);

/** Minúsculas, sin tildes ni signos: "Ibáñez-Sala, M.ª" → "ibanez sala m a". */
export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export function fichas(texto) {
  return normalizar(texto).split(' ').filter((t) => t && !IGNORAR.has(t));
}

/**
 * Índice del personal para identificar nombres.
 * frases: textos normalizados que identifican a UNA sola persona (para buscarlos dentro de un PDF).
 */
export function crearIndicePersonas(usuarios) {
  const personas = usuarios.filter((u) => u.activo !== false).map((u) => {
    const nombre = fichas(u.nombre), apellidos = fichas(u.apellidos);
    return {
      u, nombre, apellidos, todas: [...nombre, ...apellidos],
      colegiado: String(u.colegiado || '').replace(/[\s.\-]/g, '').toUpperCase(),
      email: String(u.email || '').toLowerCase()
    };
  });
  const frases = new Map();
  const anadir = (frase, id) => {
    if (!frase || frase.length < 4) return;
    if (!frases.has(frase)) frases.set(frase, new Set());
    frases.get(frase).add(id);
  };
  for (const p of personas) {
    const id = p.u.id;
    const n = p.nombre.join(' '), a = p.apellidos.join(' ');
    const n1 = p.nombre[0] || '', a1 = p.apellidos[0] || '';
    anadir(`${n} ${a}`.trim(), id);
    anadir(`${a} ${n}`.trim(), id);
    if (a) anadir(a, id);
    if (a1) {
      anadir(a1, id);
      if (n1) {
        anadir(`${n1} ${a1}`, id);
        anadir(`${a1} ${n1}`, id);
        anadir(`${n1[0]} ${a1}`, id);
        anadir(`${a1} ${n1[0]}`, id);
        if (p.apellidos[1]) anadir(`${n1[0]} ${a}`, id);
      }
    }
    if (/^\d{5,}$/.test(p.colegiado)) anadir(p.colegiado.toLowerCase(), id);
  }
  const unicas = [...frases].filter(([, ids]) => ids.size === 1)
    .map(([frase, ids]) => ({ frase, userId: [...ids][0] }))
    .sort((x, y) => y.frase.length - x.frase.length);
  return { personas, frases: unicas, porId: new Map(personas.map((p) => [p.u.id, p.u])) };
}

/**
 * Identifica a una persona a partir de un texto libre ("García Pérez, Luis", "L. García", "280811111", correo…).
 * Devuelve { userId } o { userId: null, motivo: 'desconocido' | 'ambiguo', candidatos }.
 */
export function resolverPersona(indice, texto, extra = {}) {
  const email = String(extra.email || (String(texto).includes('@') ? texto : '')).trim().toLowerCase();
  if (email) {
    const p = indice.personas.find((x) => x.email === email);
    if (p) return { userId: p.u.id };
  }
  const colegiados = [extra.colegiado, texto].map((v) => String(v ?? '').replace(/[\s.\-]/g, '').toUpperCase());
  for (const c of colegiados) {
    if (/^[A-Z0-9]{5,}$/.test(c) && /\d/.test(c)) {
      const p = indice.personas.find((x) => x.colegiado && x.colegiado === c);
      if (p) return { userId: p.u.id };
    }
  }
  const tks = fichas(texto);
  if (!tks.length) return { userId: null, motivo: 'desconocido', candidatos: [] };
  const candidatos = indice.personas.filter((p) => {
    const todas = p.todas;
    return tks.every((t) => todas.includes(t) || (t.length === 1 && todas.some((x) => x.startsWith(t)))) &&
      tks.some((t) => t.length >= 3 && todas.includes(t));
  });
  if (candidatos.length === 1) return { userId: candidatos[0].u.id };
  if (candidatos.length > 1) {
    const exactos = candidatos.filter((p) => p.todas.length === tks.length);
    if (exactos.length === 1) return { userId: exactos[0].u.id };
    return { userId: null, motivo: 'ambiguo', candidatos: candidatos.map((p) => p.u.id) };
  }
  return { userId: null, motivo: 'desconocido', candidatos: [] };
}

// ---------- fechas ----------
export const MESES = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6,
  jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, set: 9, septiembre: 9, setiembre: 9, oct: 10, octubre: 10,
  nov: 11, noviembre: 11, dic: 12, diciembre: 12
};
const NOMBRES_MES = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre';
const ABREV_MES = 'ene|feb|mar|abr|may|jun|jul|ago|sept?|set|oct|nov|dic';

export function fechaIso(anio, mes, dia) {
  anio = Number(anio); mes = Number(mes); dia = Number(dia);
  if (anio < 100) anio += 2000;
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  if (!(anio >= 2000 && anio <= 2100) || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Suma meses a {anio, mes}. */
export function sumarMes({ anio, mes }, n) {
  const t = anio * 12 + (mes - 1) + n;
  return { anio: Math.floor(t / 12), mes: (t % 12) + 1 };
}

/** Busca el mes y año de un texto ("CUADRANTE FEBRERO 2027", "febrero de 2027"). */
export function detectarMesAnio(texto) {
  const m = new RegExp(`\\b(${NOMBRES_MES})\\b(?: de| del)? (20\\d{2})\\b`).exec(normalizar(texto));
  return m ? { anio: Number(m[2]), mes: MESES[m[1]] } : null;
}

/**
 * Interpreta una fecha en formatos habituales en España. contexto = {anio, mes} para fechas sin año o sin mes.
 * Devuelve 'AAAA-MM-DD' o null.
 */
export function interpretarFecha(texto, contexto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t) return null;
  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t);
  if (m) return fechaIso(m[1], m[2], m[3]);
  m = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})\b/.exec(t);
  if (m) return fechaIso(m[3], m[2], m[1]);
  m = new RegExp(`\\b(\\d{1,2})(?:\\s+de)?[\\s./\\-]+(${NOMBRES_MES}|${ABREV_MES})\\.?(?:(?:\\s+de)?[\\s./\\-]+(\\d{2}|\\d{4}))?\\b`).exec(t);
  if (m) {
    const mes = MESES[m[2]] || MESES[m[2].slice(0, 3)];
    const anio = m[3] || (contexto && contexto.anio);
    return anio ? fechaIso(anio, mes, m[1]) : null;
  }
  m = /^(\d{1,2})[/.\-](\d{1,2})$/.exec(t);
  if (m && contexto) return fechaIso(contexto.anio, m[2], m[1]);
  m = /^(\d{1,2})$/.exec(t);
  if (m && contexto) return fechaIso(contexto.anio, contexto.mes, m[1]);
  return null;
}

// ---------- JSON de un chat de IA ----------

/** Lee el JSON pegado o subido (tolera ``` y texto alrededor). Devuelve filas crudas. */
export function leerJson(texto, contexto) {
  let t = String(texto ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  if (!t) throw new Error('Pega el JSON o elige un archivo.');
  let datos;
  try {
    datos = JSON.parse(t);
  } catch {
    const ini = [t.indexOf('{'), t.indexOf('[')].filter((i) => i >= 0);
    const fin = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (!ini.length || fin < 0) throw new Error('El texto no contiene un JSON válido.');
    try { datos = JSON.parse(t.slice(Math.min(...ini), fin + 1)); } catch {
      throw new Error('El JSON no es válido. Pide al chat que devuelva solo el bloque JSON, sin cortar.');
    }
  }
  const lista = Array.isArray(datos) ? datos : (datos && Array.isArray(datos.guardias) ? datos.guardias : null);
  if (!lista) throw new Error('El JSON debe contener una lista llamada "guardias".');
  if (!lista.length) throw new Error('La lista de guardias está vacía.');
  if (lista.length > MAX_FILAS) throw new Error(`Demasiadas guardias (máximo ${MAX_FILAS}). Divide el cuadrante por meses.`);
  return lista.map((g, i) => {
    const ref = `Elemento ${i + 1}`;
    if (!g || typeof g !== 'object' || Array.isArray(g)) return { ref, fecha: null, etiqueta: '', error: 'No es un objeto' };
    const texto = (v) => (v === undefined || v === null ? '' : String(v)).slice(0, 200);
    const persona = texto(g.persona || g.profesional || g.nombre_completo || [g.nombre, g.apellidos].filter(Boolean).join(' '));
    const notas = texto(g.notas || g.observaciones).slice(0, 500);
    return {
      ref,
      fecha: interpretarFecha(texto(g.fecha), contexto),
      fechaTexto: texto(g.fecha),
      dependeMes: !interpretarFecha(texto(g.fecha), null),
      etiqueta: persona,
      colegiado: texto(g.colegiado),
      email: texto(g.email),
      categoria: texto(g.categoria),
      tipoTexto: texto(g.tipo || g.turno || g.horas),
      notas,
      duda: /^\s*duda/i.test(notas)
    };
  });
}

/** Instrucciones para pedir el JSON a un chat de IA (Claude, ChatGPT, Gemini, Copilot…). */
export function promptIa(categorias) {
  return `Te adjunto el cuadrante de guardias de Atención Continuada en PDF. Extrae TODAS las guardias y devuélveme SOLO un bloque JSON válido, sin ningún texto antes ni después, con este formato exacto:

{
  "guardias": [
    { "fecha": "AAAA-MM-DD", "persona": "Apellidos, Nombre", "colegiado": "", "categoria": "", "notas": "" }
  ]
}

Reglas:
1. Una entrada por cada persona y cada día de guardia. Si un mismo día hay varias personas de guardia, crea una entrada para cada una.
2. "fecha" es el día en que EMPIEZA la guardia, en formato AAAA-MM-DD. Si el cuadrante solo indica el número del día, usa el mes y el año del encabezado del cuadrante.
3. Copia el nombre exactamente como aparece en el PDF; no lo completes ni lo inventes. Si aparece el número de colegiado, ponlo en "colegiado"; si no, déjalo vacío.
4. "categoria" debe ser una de estas, si se puede saber por el cuadrante: ${categorias.join(', ')}. Si no se sabe, déjala vacía.
5. No incluyas libranzas, vacaciones, permisos, bajas ni días sin guardia.
6. No calcules horas ni tipos de guardia: la aplicación los asigna según el reglamento.
7. Si algo es ilegible o dudoso, inclúyelo igualmente y explica la duda en "notas" empezando por "DUDA:".
8. Revisa al final que el número de entradas coincide con el número de guardias del cuadrante.`;
}
