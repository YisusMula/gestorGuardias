# Especificación: Guardias

## Propósito

Gestiona las guardias asignadas al personal y los tipos de guardia que determinan su horario.
Cada guardia vincula a una persona con una fecha y un tipo, y no puede solaparse con otra del mismo profesional.

## Requisitos

### Requisito: Listado de guardias para usuarios

El sistema DEBE devolver a un `usuario` únicamente sus propias guardias dentro de un rango de fechas (`guardias.listar`), con un rango máximo de 400 días.

#### Escenario: Consulta de las propias guardias

- **DADO** un usuario con guardias en marzo y en mayo
- **CUANDO** consulta el rango de marzo a abril
- **ENTONCES** recibe solo sus guardias de ese rango

#### Escenario: Rango excesivo

- **DADO** un usuario autenticado
- **CUANDO** solicita un rango superior a 400 días
- **ENTONCES** el sistema rechaza la petición con un error explicativo

### Requisito: Listado de guardias para administradores

Un `admin` o `sa` DEBE poder consultar las guardias de todo el personal, con filtros opcionales por `userId` y `categoria`.

#### Escenario: Filtro por categoría

- **DADO** guardias de personal de Medicina y de Enfermería
- **CUANDO** un administrador filtra por `categoria = Medicina`
- **ENTONCES** recibe solo las guardias del personal de Medicina

#### Escenario: Sin filtros

- **DADO** un administrador autenticado
- **CUANDO** consulta sin indicar filtros
- **ENTONCES** recibe las guardias de todo el personal

### Requisito: Composición de una guardia

Una guardia DEBE estar formada por usuario, fecha y tipo; su inicio y fin DEBEN calcularse a partir de `horaInicio` y `duracionHoras` del tipo. Las notas son opcionales y NO DEBEN superar 500 caracteres.

#### Escenario: Cálculo del horario

- **DADO** el tipo "Noche 12 h" (inicio 20:00, duración 12 h)
- **CUANDO** se crea una guardia el día `2026-03-10`
- **ENTONCES** la guardia inicia el `2026-03-10T20:00` y termina el `2026-03-11T08:00`

#### Escenario: Notas demasiado largas

- **DADO** una guardia con notas de 501 caracteres
- **CUANDO** se intenta guardar
- **ENTONCES** el sistema rechaza la operación

### Requisito: Compatibilidad de tipo y categoría

Un tipo de guardia DEBE estar permitido para la categoría del usuario, y el usuario DEBE estar activo para recibir una guardia.

#### Escenario: Tipo no permitido para la categoría

- **DADO** un usuario de categoría Medicina
- **CUANDO** se le asigna una guardia de tipo "Día 12 h" (no permitido para Medicina)
- **ENTONCES** el sistema rechaza la asignación

#### Escenario: Usuario inactivo

- **DADO** un usuario desactivado
- **CUANDO** se intenta crearle una guardia
- **ENTONCES** el sistema rechaza la operación

### Requisito: Sin solapamientos

Una persona NO DEBE tener dos guardias cuyos intervalos se solapen.

#### Escenario: Solapamiento detectado

- **DADO** un profesional con una guardia de 08:00 a 08:00 del día siguiente
- **CUANDO** se le intenta asignar otra guardia que empieza dentro de ese intervalo
- **ENTONCES** el sistema responde "Solapamiento con otra guardia"

### Requisito: Gestión de guardias reservada a administradores

Solo los roles `admin` y `sa` DEBEN poder crear, actualizar y eliminar guardias (`guardias.crear`, `guardias.actualizar`, `guardias.eliminar`).

#### Escenario: Usuario intenta crear una guardia

- **DADO** un usuario con rol `usuario`
- **CUANDO** invoca `guardias.crear`
- **ENTONCES** el sistema rechaza la acción por falta de permisos

#### Escenario: Administrador actualiza una guardia

- **DADO** un administrador y una guardia existente
- **CUANDO** cambia su tipo o su titular
- **ENTONCES** la modificación se aplica si no genera solapamientos

### Requisito: Cancelación de propuestas al modificar guardias

Al eliminar o reasignar una guardia, el sistema DEBE cancelar las propuestas de cambio pendientes que la involucren.

#### Escenario: Eliminación de una guardia con propuesta pendiente

- **DADO** una guardia implicada en una propuesta de cambio en estado pendiente
- **CUANDO** un administrador la elimina
- **ENTONCES** la propuesta pasa a estado `anulado`

#### Escenario: Reasignación de una guardia con propuesta pendiente

- **DADO** una guardia implicada en una propuesta de cambio en estado pendiente
- **CUANDO** un administrador la reasigna a otro profesional
- **ENTONCES** la propuesta se anula

### Requisito: Tipos de guardia por defecto

El sistema DEBE incluir los tipos de guardia por defecto con los horarios y categorías siguientes.

| Tipo | Inicio | Duración | Categorías |
|------|--------|----------|------------|
| Guardia 24 h | 08:00 | 24 h | Medicina |
| Día 12 h | 08:00 | 12 h | Enfermería, Celador, TES |
| Noche 12 h | 20:00 | 12 h | Enfermería, Celador, TES |

#### Escenario: Primera carga del sistema

- **DADO** una hoja `TiposGuardia` sin datos
- **CUANDO** se inicializa el sistema
- **ENTONCES** existen los tres tipos por defecto

### Requisito: Consulta de tipos de guardia

El sistema DEBE devolver los tipos de guardia configurados mediante `tipos.listar`.

#### Escenario: Listado de tipos

- **DADO** tipos de guardia configurados
- **CUANDO** se invoca `tipos.listar`
- **ENTONCES** se devuelven todos los tipos con su inicio, duración y categorías

### Requisito: Gestión de tipos reservada al superadministrador

Solo el rol `sa` DEBE poder crear, editar y eliminar tipos de guardia (`tipos.guardar`, `tipos.eliminar`).

#### Escenario: Administrador intenta editar un tipo

- **DADO** un usuario con rol `admin`
- **CUANDO** invoca `tipos.guardar`
- **ENTONCES** el sistema rechaza la acción

#### Escenario: Eliminación de tipo en uso

- **DADO** un tipo de guardia asignado a al menos una guardia
- **CUANDO** el `sa` intenta eliminarlo
- **ENTONCES** el sistema rechaza la eliminación

### Requisito: Auditoría de modificaciones

Toda modificación de guardias o tipos de guardia DEBE quedar registrada en `Auditoria`.

#### Escenario: Alta de guardia auditada

- **DADO** un administrador que crea una guardia
- **CUANDO** la operación se completa
- **ENTONCES** existe una entrada en `Auditoria` que identifica la acción y el autor
