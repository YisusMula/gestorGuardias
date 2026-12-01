# Especificación: Cambios de guardia

## Propósito

Permite a los profesionales proponer cambios sobre sus guardias con compañeros de su misma categoría, con aprobación final de la administración.
Hay dos tipos de propuesta: cesión e intercambio.

## Requisitos

### Requisito: Tipos de propuesta

Una propuesta DEBE ser de tipo `cesion` (ceder una guardia propia a un compañero) o `intercambio` (cambiar una guardia propia por una guardia de un compañero).

#### Escenario: Cesión

- **DADO** un usuario con una guardia futura
- **CUANDO** propone ceder esa guardia a un compañero
- **ENTONCES** se crea una propuesta de tipo `cesion`

#### Escenario: Intercambio

- **DADO** un usuario con una guardia futura y un compañero con otra guardia futura
- **CUANDO** propone intercambiarlas
- **ENTONCES** se crea una propuesta de tipo `intercambio`

### Requisito: Validaciones al crear una propuesta

El sistema DEBE validar que el compañero esté activo, pertenezca a la misma categoría y sea distinto del solicitante. Las guardias DEBEN ser futuras (inicio posterior a la fecha y hora actuales), la guardia de origen DEBE pertenecer al solicitante y la de destino, al compañero.

#### Escenario: Compañero de otra categoría

- **DADO** un usuario de categoría Enfermería
- **CUANDO** intenta proponer un cambio a un profesional de Medicina
- **ENTONCES** el sistema rechaza la propuesta

#### Escenario: Guardia pasada

- **DADO** una guardia cuyo inicio ya ha ocurrido
- **CUANDO** se intenta incluir en una propuesta
- **ENTONCES** el sistema rechaza la propuesta

#### Escenario: Guardia de origen ajena

- **DADO** una guardia que pertenece a otro profesional
- **CUANDO** un usuario la incluye como guardia de origen
- **ENTONCES** el sistema rechaza la propuesta

### Requisito: Una propuesta pendiente por guardia

Una guardia de origen NO DEBE estar en más de una propuesta pendiente a la vez.

#### Escenario: Segunda propuesta sobre la misma guardia

- **DADO** una guardia con una propuesta en estado `pendiente_companero`
- **CUANDO** el mismo usuario intenta crear otra propuesta sobre esa guardia
- **ENTONCES** el sistema la rechaza

### Requisito: Directorio de compañeros acotado

`companeros.listar` DEBE devolver a un `usuario` únicamente el identificador, nombre y categoría de los compañeros activos de su misma categoría. `companeros.guardias` DEBE devolver solo las guardias futuras (identificador, fecha, tipo, inicio y fin) de un compañero de su misma categoría.

#### Escenario: Listado de compañeros

- **DADO** compañeros activos de la misma y de otra categoría
- **CUANDO** un usuario consulta `companeros.listar`
- **ENTONCES** recibe solo los de su categoría y sin email ni número de colegiado

#### Escenario: Guardias de un compañero para intercambio

- **DADO** un compañero de su categoría con guardias pasadas y futuras
- **CUANDO** un usuario consulta `companeros.guardias` para ese compañero
- **ENTONCES** recibe únicamente las guardias futuras

### Requisito: Flujo de estados

Una propuesta DEBE seguir el flujo `pendiente_companero` → `pendiente_admin` (si el compañero acepta) → `aprobado` o `rechazado`. Si el compañero rechaza, pasa a `rechazado_companero`. El solicitante PUEDE cancelarla mientras esté pendiente, pasando a `cancelado`.

#### Escenario: Aceptación del compañero

- **DADO** una propuesta en `pendiente_companero`
- **CUANDO** el compañero la acepta
- **ENTONCES** pasa a `pendiente_admin`

#### Escenario: Rechazo del compañero

- **DADO** una propuesta en `pendiente_companero`
- **CUANDO** el compañero la rechaza
- **ENTONCES** pasa a `rechazado_companero`

#### Escenario: Cancelación por el solicitante

- **DADO** una propuesta pendiente creada por un usuario
- **CUANDO** el solicitante la cancela (`cambios.cancelar`)
- **ENTONCES** pasa a `cancelado`

### Requisito: Anulación por cambios concurrentes

Si una guardia implicada cambia de titular o se elimina mientras la propuesta está pendiente, la propuesta DEBE pasar a `anulado`.

#### Escenario: Guardia reasignada antes de resolver

- **DADO** una propuesta pendiente que involucra una guardia
- **CUANDO** esa guardia cambia de titular
- **ENTONCES** la propuesta pasa a `anulado`

### Requisito: Aprobación con revalidación atómica

Al aprobar, el administrador DEBE provocar que el sistema revalide la titularidad y los solapamientos, y reasigne las guardias de forma atómica. Si la validación falla, la aprobación DEBE fallar con un error explicativo.

#### Escenario: Aprobación válida

- **DADO** una propuesta en `pendiente_admin` cuyas guardias siguen igual
- **CUANDO** un administrador la aprueba (`cambios.resolver`)
- **ENTONCES** las guardias se reasignan y la propuesta pasa a `aprobado`

#### Escenario: Aprobación con solapamiento sobrevenido

- **DADO** una propuesta en `pendiente_admin` cuya reasignación generaría un solapamiento
- **CUANDO** un administrador intenta aprobarla
- **ENTONCES** la aprobación falla con un mensaje explicativo y ninguna guardia cambia

#### Escenario: Rechazo por administrador

- **DADO** una propuesta en `pendiente_admin`
- **CUANDO** un administrador la rechaza
- **ENTONCES** pasa a `rechazado` y las guardias no cambian

### Requisito: Notificaciones por correo

El sistema DEBE enviar un correo al compañero cuando se propone un cambio, a los administradores cuando la propuesta pasa a `pendiente_admin`, y a ambas partes cuando se resuelve.

#### Escenario: Propuesta nueva

- **DADO** un usuario que crea una propuesta
- **CUANDO** se registra la propuesta
- **ENTONCES** el compañero recibe un correo

#### Escenario: Paso a revisión administrativa

- **DADO** una propuesta aceptada por el compañero
- **CUANDO** pasa a `pendiente_admin`
- **ENTONCES** los administradores reciben un correo

#### Escenario: Resolución

- **DADO** una propuesta aprobada o rechazada por un administrador
- **CUANDO** se resuelve
- **ENTONCES** el solicitante y el compañero reciben un correo

### Requisito: Visibilidad de propuestas

Un `usuario` DEBE ver solo las propuestas en las que es solicitante o destinatario (`cambios.listar`). Un `admin` o `sa` DEBE ver todas las propuestas.

#### Escenario: Usuario ajeno

- **DADO** una propuesta entre otros dos profesionales
- **CUANDO** un usuario no implicado consulta `cambios.listar`
- **ENTONCES** la propuesta no aparece en su listado

#### Escenario: Administrador

- **DADO** propuestas de todo el personal
- **CUANDO** un administrador consulta `cambios.listar`
- **ENTONCES** recibe todas ellas

### Requisito: Respuesta del compañero

El compañero destinatario DEBE poder aceptar o rechazar una propuesta recibida mediante `cambios.responder`.

#### Escenario: Respuesta a propuesta recibida

- **DADO** una propuesta en `pendiente_companero` dirigida al usuario
- **CUANDO** la responde
- **ENTONCES** el sistema actualiza su estado según la decisión

### Requisito: Auditoría de cambios

Toda creación, respuesta, resolución o cancelación de una propuesta DEBE quedar registrada en `Auditoria`.

#### Escenario: Resolución auditada

- **DADO** una propuesta aprobada
- **CUANDO** la aprobación se completa
- **ENTONCES** existe una entrada en `Auditoria` con la acción y el administrador responsable
