# Cambio: cumplimiento de la Instrucción 1-2027 (Atención Continuada, Departamento de Salud de Elda)

Fuente: *Instrucción interna de organización y funcionamiento de la Atención Continuada del Departamento de
Salud de Elda* (Dirección de Atención Primaria, nov. 2026), en desarrollo del Decreto 72/2001.

## Por qué

El gestor debe aplicar el reglamento: horarios de guardia, límites de horas, descansos, libranzas,
permutas, incidencias, residentes y exenciones. Las reglas se comprueban **en el servidor**, de modo que no se
pueden saltar desde la interfaz.

## Matriz de cumplimiento

| Artículo | Exigencia | Implementación | Tipo |
|---|---|---|---|
| Cap. I | Propuesta de cuadrante antes del 15/11 (feb–jun) y del 15/05 (jul–ene) | **Periodos de planificación** con fecha límite, estado *borrador* → *publicado* (cuadrante definitivo). Las guardias de un periodo en borrador se ven como *provisionales*. Aviso si un periodo no está publicado al llegar su fecha límite. Generación automática de la propuesta | Gestión |
| Cap. II.1 | Días no festivos: 15:00 → 08:00 (17 h) | Tipo «Laborable 17 h», solo asignable en días laborables | **Bloqueo** |
| Cap. II.2 | Sábados, domingos y festivos: 08:00 → 08:00 (24 h) | Tipo «Fin de semana y festivo 24 h», solo en sábados, domingos y festivos. Calendario de **festivos** editable (precargados los nacionales; los autonómicos y locales se añaden) | **Bloqueo** |
| Cap. II.3 | Sin turnos internos que alteren el dispositivo | Las guardias son indivisibles: no se pueden partir ni ceder parcialmente | Diseño |
| Cap. III EAP 2 | Máximo 425 h/año | Límite anual por persona (año de inicio de la guardia) | **Bloqueo** |
| Cap. III EAP 3–4 | Ampliación voluntaria hasta 850 h/año (solicitada en noviembre por la plataforma Z) | Administración registra la ampliación concedida por persona y año (425–850 h) | Gestión + **bloqueo** |
| Cap. III EAP 5 | Que no falte personal de EAP por la tarde ni en vacaciones | Responsabilidad del Jefe de Zona: el aviso de coincidencias (Cap. IV.2) y el cómputo le ayudan | Ayuda |
| Cap. III AC 1 | Contratos de AC: máximo 2.297 h/año | Límite según el tipo de personal | **Bloqueo** |
| Cap. III AC 2 | Contratos de AC: 136–210 h/mes | Máximo 210 h/mes, bloqueante. Mínimo 136 h/mes, señalado en el cómputo | **Bloqueo** / aviso |
| Cap. III Principios | Necesidad, equidad, continuidad, libranzas, supervisión | Los candidatos y la generación automática priorizan a quien lleva menos horas. Todo queda auditado | Ayuda |
| Cap. IV.1 | Descanso obligatorio tras la guardia | Separación mínima entre guardias de la misma persona (24 h por defecto, configurable) | **Bloqueo** |
| Cap. IV.2 | Evitar coincidencia de dos profesionales del mismo EAP y categoría (dos libranzas simultáneas); excepcionalmente con conformidad del Jefe de Zona | Se detecta y exige una **autorización expresa con motivo**, que queda auditada | **Autorización** |
| Cap. IV.3–4 | 7 guardias trimestrales con libranza; hasta 6 domingos o festivos anuales con libranza adicional; disfrute al final del trimestre (las del 4.º trimestre, hasta el 15 de enero) | **Cómputo** por persona: guardias y horas por trimestre, libranzas generadas y libranzas adicionales por domingo o festivo, con su plazo de disfrute | Informe |
| Cap. V | Permisos y vacaciones por la WEB DE PERMISOS; vacaciones como máximo de un tercio de la categoría | Fuera del ámbito: la Instrucción obliga a usar la web de permisos | No aplica |
| Cap. VI Incidencias | Causa justificada (IT, ingreso, familiar, otra), comunicada cuanto antes | El profesional **comunica una incidencia** en su guardia. Se avisa a administración, que busca sustituto entre los candidatos válidos. Solo se guarda la categoría de la causa (minimización: datos de salud) | Flujo |
| Cap. VI Permutas 1 | Tras el cuadrante definitivo, los cambios se hacen solo por **permuta** | Las cesiones quedan desactivadas (configurable). No se permuta una guardia provisional | **Bloqueo** |
| Cap. VI Permutas 2 | Las permutas no pueden generar exceso de jornada ni alterar el cómputo | Las dos guardias deben durar lo mismo, y se revalidan límites, descansos y coincidencias para ambas personas | **Bloqueo** |
| Cap. VI Permutas 3 | Comunicación previa a la supervisión | Aceptación del compañero y aprobación de administración (Jefes de Zona, coordinación) | Flujo |
| Cap. VII | Los residentes MIR/EIR no son personal estructural y siempre están supervisados | Tipo de personal *Residente*: su guardia exige un profesional de plantilla de su categoría en el mismo turno; no permuta con plantilla; no cuenta como candidato para cubrir | **Bloqueo** |
| Cap. VIII Incorporaciones | Las incorporaciones posteriores cubren prioritariamente las incidencias | La búsqueda de sustituto muestra a todo el personal válido, ordenado por menos horas | Ayuda |
| Cap. VIII Exención | Mayores de 55 años exentos, previa solicitud anual y resolución | Administración marca la exención concedida por persona y año, y se bloquea la asignación. No se guarda la fecha de nacimiento (minimización) | **Bloqueo** |

## Decisiones (configurables en la pestaña `Config`)

| Clave | Valor por defecto | Motivo |
|---|---|---|
| `DESCANSO_HORAS` | 24 | Libranza del día siguiente a la guardia |
| `PERMITIR_CESIONES` | no | Cap. VI: solo permutas |
| `PERMUTA_MISMA_DURACION` | si | Cap. VI: no alterar el cómputo horario |
| `EVITAR_COINCIDENCIA_CENTRO` | si | Cap. IV.2 |
| `LIMITE_EAP` / `LIMITE_EAP_AMPLIADO` | 425 / 850 | Cap. III |
| `LIMITE_AC_ANUAL` / `AC_MIN_MES` / `AC_MAX_MES` | 2297 / 136 / 210 | Cap. III |
| `GUARDIAS_TRIMESTRE_LIBRANZA` / `FESTIVOS_LIBRANZA_ANUAL` | 7 / 6 | Cap. IV |
| `CENTROS` | (lista) | Equipos de Atención Primaria / Zonas Básicas |

## Datos nuevos

- `Usuarios`: `centro` (EAP o Zona Básica) y `tipoPersonal` (`eap` | `ac` | `residente`).
- `Guardias.excepcion`: motivo de la autorización excepcional.
- `TiposGuardia.dias`: `laborable` | `festivo` | `todos`.
- Pestañas nuevas: `Festivos`, `Limites` (ampliaciones y exenciones por año), `Periodos`, `Incidencias`.

Para actualizar una instalación existente basta con volver a ejecutar `instalar()`: añade las columnas y
pestañas nuevas sin tocar los datos.
