// Derivación de la contraseña en el navegador. La contraseña nunca sale del dispositivo.
// Debe coincidir con dev/gas-mock.js (derivarPassword).
const SAL_GLOBAL = 'gestor-guardias|v1';
const ITERACIONES = 150000;
export const LONGITUD_MINIMA = 10;

export async function derivarPassword(password) {
  if (!window.crypto || !crypto.subtle) {
    throw new Error('Tu navegador no permite el inicio de sesión seguro. Usa una versión reciente de Chrome, Safari, Firefox o Edge.');
  }
  const enc = new TextEncoder();
  const clave = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(SAL_GLOBAL), iterations: ITERACIONES }, clave, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Devuelve un mensaje de error o null si la contraseña es aceptable. */
export function validarPassword(pw, repetida, identificadores = []) {
  if (pw.length < LONGITUD_MINIMA) return `La contraseña debe tener al menos ${LONGITUD_MINIMA} caracteres.`;
  if (pw.length > 200) return 'La contraseña es demasiado larga.';
  if (/^(.)\1+$/.test(pw)) return 'La contraseña no puede ser un único carácter repetido.';
  const baja = pw.toLowerCase();
  if (['1234567890', 'contraseña', 'contrasena', 'password12', 'qwertyuiop'].some((x) => baja.includes(x))) {
    return 'La contraseña es demasiado común.';
  }
  if (identificadores.some((i) => i && i.length >= 4 && baja.includes(String(i).toLowerCase().split('@')[0]))) {
    return 'La contraseña no debe contener tu correo ni tu número de colegiado.';
  }
  if (repetida !== undefined && pw !== repetida) return 'Las contraseñas no coinciden.';
  return null;
}
