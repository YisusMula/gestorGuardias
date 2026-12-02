# Proyecto: Gestor de Guardias (centro de salud)

Documento fuente de verdad del diseño (metodología *spec-driven*, formato OpenSpec).
Las especificaciones por capacidad están en `openspec/specs/<capacidad>/spec.md`.

## Objetivo

Web sencilla, gratuita, *responsive* e instalable (PWA) para que 30–50 profesionales de un
centro de salud consulten sus guardias y propongan cambios, y para que la administración las gestione.

## Arquitectura

```
web/ (PWA estática, GitHub Pages)  --HTTPS POST JSON-->  backend/ (Google Apps Script Web App)  -->  Google Sheets (privada)
```

- **Frontend**: HTML + CSS + JavaScript sin *build* (módulos ES). Calendario con FullCalendar 6 (MIT) incluido en `web/vendor/`.
- **Backend**: Apps Script vinculado a la hoja de cálculo. Desplegado como *Web App* "Ejecutar como: yo" y "Acceso: cualquiera".
  Toda la autenticación y autorización se hace en el backend; la hoja **nunca** se comparte.
- **Base de datos**: pestañas de la hoja: `Usuarios`, `Sesiones`, `Tokens`, `Guardias`, `TiposGuardia`, `Cambios`, `Auditoria`, `Config`.
  Todas las celdas en formato texto (`@`) para evitar conversiones automáticas; los textos que empiezan por `= + - @` se escapan (inyección de fórmulas).
- **Desarrollo y pruebas**: `dev/` ejecuta el mismo código `.gs` en Node con una hoja simulada en memoria, sirviendo la web y la API en local; `tests/` contiene pruebas unitarias (node:test) y de extremo a extremo (Playwright).

## Normativa aplicable

El software cumple la **Instrucción 1-2027 de organización y funcionamiento de la Atención Continuada** del
Departamento de Salud de Elda (Decreto 72/2001). Ver `changes/normativa-ac-elda/proposal.md` (matriz de cumplimiento).

## Roles

| Rol | Puede |
|-----|-------|
| `usuario` | Ver **solo sus** guardias. Proponer cambios (intercambio o cesión) a compañeros de su **misma categoría**. Aceptar/rechazar propuestas recibidas. Cancelar las suyas pendientes. Cambiar su contraseña. |
| `admin` | Todo lo anterior + ver todas las guardias, crear/editar/borrar guardias, aprobar/rechazar cambios, dar de alta y editar personal con rol `usuario`. |
| `sa` | Superadministrador (desarrollador). Todo lo anterior + gestionar administradores, tipos de guardia y consultar la auditoría. |

## Categorías y tipos de guardia

Categorías (configurables en `Config.CATEGORIAS`): Medicina, Enfermería, Celador, TES.
Tipos por defecto según la Instrucción 1-2027, Cap. II (editables por `sa`):

| Tipo | Inicio | Duración | Días |
|------|--------|----------|------|
| Laborable 17 h | 15:00 | 17 h | Lunes a viernes no festivos |
| Festivo 24 h | 08:00 | 24 h | Sábados, domingos y festivos |

Fechas y horas se guardan como texto local `YYYY-MM-DD` / `YYYY-MM-DDTHH:mm` (zona Europe/Madrid).

## Seguridad (requisitos transversales)

1. **Contraseñas**: el navegador deriva `PBKDF2-SHA256(contraseña, sal_global, 150 000 it.)`; el servidor guarda
   `HMAC-SHA256(pepper, sal_usuario + ":" + derivado)`. El *pepper* vive en *Script Properties*, nunca en la hoja.
   Mínimo 10 caracteres (validado en el cliente).
2. **Sesiones**: token aleatorio de 244 bits; en la hoja solo se guarda su SHA-256. Caducan a los 14 días sin uso (máximo 30 días). Logout y desactivación revocan sesiones.
3. **Fuerza bruta**: 5 intentos fallidos → bloqueo 15 min por identificador. Recuperación: máx. 3 correos/hora por identificador.
4. **Sin enumeración de usuarios**: login y recuperación devuelven mensajes genéricos.
5. **Recuperación de contraseña**: enlace de un solo uso válido 60 min (invitación: 72 h), token en el fragmento `#` de la URL; solo se guarda su hash.
6. **Mínima exposición de datos**: las respuestas se construyen con listas blancas de campos. Un `usuario` nunca recibe email ni número de colegiado de otros; solo nombre/categoría de compañeros y fechas de sus guardias cuando prepara un intercambio.
7. **Frontend**: CSP estricta, nunca `innerHTML` con datos, sin dependencias externas en tiempo de ejecución, datos locales borrados al cerrar sesión.
8. **Auditoría** de inicios de sesión, cambios de contraseña y toda modificación de datos.
9. **Concurrencia**: escrituras bajo `LockService`.
10. **Errores**: el backend nunca devuelve trazas; mensajes en español y códigos estables.

## Convenciones

- Idioma de la interfaz, mensajes y código de dominio: español.
- API: un único `POST` con cuerpo `{"accion": "...", "token": "...", "datos": {...}}` y respuesta `{"ok": true, "datos": ...}` o `{"ok": false, "error": {"codigo": "...", "mensaje": "..."}}`.
- Peticiones con `Content-Type: text/plain` para evitar *preflight* CORS de Apps Script.
