# Reglas de negocio: roles, permisos y flujo de solicitudes

**Actualizado el 3 de diciembre de 2026 (D-87, D-88 y D-91 a D-98).** Reúne lo que antes eran `03-roles-y-permisos.md` y `04-flujo-solicitudes.md`. Los campos de cada entidad están en `12-atributos.md`; el porqué de cada regla, en `decisiones.md`; el esquema y los triggers que las aplican, en `db/`.

---

# Parte 1. Roles y permisos

## Roles
- **Programador** (varios usuarios): llena solicitudes y consulta las suyas. No necesita una especialidad de usuario; es un usuario con este rol.
- **Trabajador de BD** (~10; en la interfaz se llama **DBA**): mantiene el inventario y ejecuta las solicitudes que se le asignan.
- **Administrador** (2-3): trabajador con funciones adicionales de recepción, asignación y gestión de usuarios.

## Matriz rol × acción
✔ = permitido · ✖ = no permitido · 🔸 = solo las propias o asignadas

| Acción | Programador | Trabajador (DBA) | Administrador |
|---|:-:|:-:|:-:|
| Iniciar sesión | ✔ | ✔ | ✔ |
| Mi cuenta: cambiar su contraseña y su nombre de usuario | ✔ | ✔ | ✔ |
| **Inventario** | | | |
| Consultar el inventario general | ✖ | ✔ | ✔ |
| Crear y modificar registros | ✖ | ✔ | ✔ |
| Dar de alta hosts físicos, redes y VLANs | ✖ | ✔ | ✔ |
| Eliminar (lógico) registros | ✖ | ✔ | ✔ |
| Restaurar registros eliminados (motivo obligatorio) | ✖ | ✔ | ✔ |
| Activar o inactivar un registro | ✖ | ✔ | ✔ |
| Cambiar la fecha de vencimiento | ✖ | ✔ | ✔ |
| Ver historial de cambios | ✖ | ✔ | ✔ |
| Exportar inventario (PDF/Excel) | ✖ | ✔ | ✔ |
| Ver el panel de indicadores del inventario | ✖ | ✔ | ✔ |
| Ver los indicadores de solicitudes del panel (por estado y por encargado) | ✖ | ✖ | ✔ |
| Ver "Servicios por vencer" en el Inicio | ✖ | ✔ | ✔ |
| Mantener catálogos (Administración › Catálogos) | ✖ | ✔ | ✔ |
| Importar registros desde Excel (Administración › Importar) | ✖ | ✔ | ✔ |
| Abrir, **solo para leer**, la solicitud de origen desde un servicio o proyecto | ✖ | ✔ | ✔ |
| **Solicitudes** | | | |
| Crear solicitud (proyecto y servicios) | ✔ | ✖ | ✖ |
| Elegir un proyecto existente al solicitar (sugerencias por letra) | ✔ | — | — |
| Escribir un proyecto, área o dependencia que no existe (queda como texto en la solicitud) | ✔ | — | — |
| Ver sus solicitudes y su información relacionada (estatus, encargado, proyecto, servicios, VM, IP) | 🔸 | — | — |
| Ver el historial de estados de sus solicitudes, con el motivo de pendiente | 🔸 | — | — |
| Editar su solicitud | 🔸 hasta antes de Finalizado | — | — |
| Editar una solicitud (datos generales y servicios solicitados) | ✖ | 🔸 las asignadas | ✔ |
| Cancelar una solicitud | 🔸 hasta antes de Finalizado | 🔸 las asignadas | ✔ en cualquier estado no final |
| Ver la bandeja de todas las solicitudes | ✖ | ✖ | ✔ |
| Asignar / reasignar solicitudes | ✖ | ✖ | ✔ |
| Ver sus listados de solicitudes (Asignadas a mí, En curso y pendientes, archivo) | — | 🔸 | ✔ (todas) |
| Cambiar estado (iniciar, pendiente, retomar, finalizar) | ✖ | 🔸 las asignadas | ✔ |
| Crear en el inventario lo solicitado y vincularlo | ✖ | 🔸 las asignadas, En curso | ✔ las En curso |
| Reabrir una solicitud finalizada (motivo obligatorio) | ✖ | 🔸 las asignadas | ✔ |
| Notas de la solicitud (ver y editar) | ✖ | 🔸 las asignadas | ✔ |
| Comentarios adicionales (campo de la solicitud) | ✔ al crearla y editarla | — | — |
| Ver archivo de solicitudes finalizadas y canceladas | 🔸 las suyas | 🔸 las suyas | ✔ (todas) |
| Exportar solicitudes (PDF/Excel) | ✖ | 🔸 las que ve | ✔ |
| **Usuarios** | | | |
| Crear / editar / desactivar usuarios, restablecer contraseñas | ✖ | ✖ | ✔ |

## Reglas de permisos
1. **Los permisos se validan dos veces: en NestJS y en la base de datos** (D-97). NestJS (guards y una sola política de acceso a solicitudes) da los mensajes claros y filtra los listados; la base rechaza lo que el rol no puede hacer aunque NestJS tuviera un error. La interfaz solo oculta lo que no corresponde.
2. El programador solo tiene tres pantallas: crear solicitud, "Mis solicitudes" y Mi cuenta. Nunca ve solicitudes de otros ni el inventario general, aunque conozca la URL.
3. La información que ve el programador de sus solicitudes es un subconjunto definido: estatus, encargado, proyecto, servicios y, a través de cada servicio, su VM y su IP. No ve las Notas.
4. **Cada DBA ve en sus listados y en su Inicio solo las solicitudes que tiene asignadas**; el administrador ve todas. Una solicitud ajena solo se abre desde el servicio o el proyecto que se creó para ella, y es de solo lectura: no se modifica, no se reabre y no se vinculan elementos. En el servidor, la lectura por identificador está permitida a todo el departamento (también en la base); lo que se restringe son los listados y las escrituras.
5. Todo cambio queda registrado con el usuario que lo hizo; no existe un usuario «Sistema» (D-93): los cambios automáticos los firma quien ejecuta la acción.
6. El menú **Administración** muestra "Catálogos" e "Importar" al DBA y al administrador; "Usuarios" solo al administrador. Si un DBA entra por URL a Usuarios, ve la pantalla "Acceso denegado".
7. No se puede desactivar a un usuario que tenga solicitudes vigentes asignadas; primero se reasignan (también lo impide la base).
8. **Reapertura:** la solicitud vuelve a Pendiente con el mismo encargado. Si ese usuario está inactivo, solo el administrador la reabre y la asigna a alguien.
9. **Todos los DBA** ven, modifican y eliminan sin excepción todo el inventario (proyectos, servicios, servidores virtuales, hosts, IP, redes y VLANs). La única excepción de lectura son las solicitudes de la regla 4.
10. El programador nunca agrega valores a los catálogos: un proyecto, área o dependencia que no existe queda como texto en su solicitud y el DBA decide si lo crea.

## Cómo se aplica en la base de datos (D-97)
- **Roles de PostgreSQL:** `rol_login`, `rol_programador`, `rol_dba` y `rol_administrador`. La cuenta de NestJS (`app_api`) no tiene permisos propios: en cada petición, la transacción empieza con `SET LOCAL ROLE` del rol del usuario de la sesión y fija `app.usuario_id`. Las lecturas también van dentro de una transacción así.
- **Programador:** permisos por columna (sin `solicitud.notas`; de `proyecto` solo `id` y `nombre`; de servicio, VM e IP solo lo que se muestra) y seguridad por fila: solo sus solicitudes y tarjetas, y lo ligado a ellas. Solo puede cancelar su solicitud o editarla hasta antes de Finalizado; las tarjetas ya creadas quedan bloqueadas. Sus consultas con Prisma usan siempre `select` con las columnas permitidas.
- **DBA:** todo el inventario; en solicitudes lee cualquiera por identificador y modifica solo las asignadas a él.
- **Administrador:** todo lo del DBA, todas las solicitudes y los usuarios (sin poder leer el hash de las contraseñas).
- **Historial de cambios:** ningún rol lo escribe; solo el trigger.
- **Inicio de sesión:** usa `rol_login`, que solo lee al usuario que se autentica, actualiza sus intentos y maneja la tabla `sesion`.
- **Pruebas:** `db/05_pruebas.sql` comprueba lo que cada rol puede y no puede hacer.

---

# Parte 2. Flujo de solicitudes

## Qué contiene una solicitud
- **Datos generales:** `folio` (automático, consecutivo por año), número de oficio (`num_oficio`, de una plataforma externa), dependencia o entidad solicitante, área, responsable y **comentarios adicionales** (campo de texto de la propia solicitud; ahí el programador avisa, por ejemplo, que necesita un servidor nuevo). La fecha y el programador que la crea se registran automáticamente (`creado_en` y `creado_por_id`).
- **Dependencia, área y proyecto:** el programador ve sugerencias de lo ya registrado mientras escribe (D-41). Si lo que necesita no existe, queda como **texto en la solicitud** y no se crea nada en el catálogo; el DBA decide si lo crea (D-87).
- **Proyecto:** existente (elegido de las sugerencias) o **nuevo** (solo el nombre, como texto). Un proyecto puede recibir muchas solicitudes con el tiempo.
- **Servicios solicitados (tarjetas):** uno o varios servicios de cualquier tipo: aplicación, API o base de datos. Cada tarjeta puede indicar su **fecha de vencimiento**, que se elige en un calendario (o "Indefinido"); la web bloquea el primer mes y la base exige al menos un día posterior a hoy (D-92).
- **Solicitud de base de datos:** solo el nombre es obligatorio. Al continuar, un diálogo pregunta si el programador necesita llenar el resto; si no, la configuración queda en manos del DBA (D-65).
- **Notas:** campo de texto largo de uso interno del departamento (lo editan el encargado y el administrador). El programador no lo ve.
- **No se solicitan:** servidores virtuales, IP, VLANs, redes ni hosts físicos. Los DBA los relacionan con los servicios (servicio → VM → IP → VLAN) y el programador los ve a través de su servicio.

## Estados de la solicitud
| Estado | Significado |
|---|---|
| **Solicitado** | Recibida; nadie la tiene. |
| **Asignado** | El administrador la asignó; el encargado aún no la inicia. |
| **En curso** | El encargado la está realizando. |
| **Pendiente** | No se pudo terminar por ahora. Exige motivo. Se puede repetir. |
| **Finalizado** | Terminada; pasa al archivo. La pueden **reabrir** el administrador y el encargado (vuelve a Pendiente). |
| **Cancelado** | Retirada antes de terminarse. Estado final. |

Son los **mismos estados de una sola solicitud**: la solicitud conserva su folio durante todo el flujo. Son **distintos de los del inventario** (Activo, Inactivo, Eliminado; D-57).

```mermaid
stateDiagram-v2
    [*] --> Solicitado: Programador envía
    Solicitado --> Asignado: Admin asigna
    Asignado --> EnCurso: Encargado inicia
    EnCurso --> Pendiente: Encargado (motivo obligatorio)
    Pendiente --> EnCurso: Encargado retoma
    EnCurso --> Finalizado: Encargado finaliza
    Finalizado --> Pendiente: Admin o encargado reabre (motivo obligatorio)
    Asignado --> Asignado: Admin reasigna
    EnCurso --> Asignado: Admin reasigna
    Pendiente --> Asignado: Admin reasigna
    Solicitado --> Cancelado: Programador, encargado o admin
    Asignado --> Cancelado: Programador, encargado o admin
    EnCurso --> Cancelado: Programador, encargado o admin
    Pendiente --> Cancelado: Programador, encargado o admin
    Cancelado --> [*]
```

Mientras no esté Finalizada ni Cancelada, el programador puede editar su solicitud en cualquier estado sin cambiar el estado (ver "Ediciones"). El administrador y el encargado también la modifican sin cambiar el estado.

**La base de datos valida estas transiciones** (D-96): un cambio fuera de la tabla siguiente se rechaza aunque la aplicación lo pidiera, y es la base la que fija `cerrada_en` (al finalizar o cancelar; se limpia al reabrir) y suma 1 a `version` en cada edición.

## Transiciones permitidas
| De | A | Quién | Reglas |
|---|---|---|---|
| (nueva) | Solicitado | Programador | Se registran folio, fecha, programador, proyecto (existente o texto) y tarjetas (al menos una). **No se crea nada en el inventario** (D-58). |
| Solicitado / Asignado / En curso / Pendiente | Cancelado | Programador (la suya) | Motivo **opcional** en Solicitado y **obligatorio** desde Asignado. Aplica D-68 a lo ya creado. |
| Solicitado / Asignado / En curso / Pendiente | Cancelado | Administrador y DBA encargado | **Motivo obligatorio** (D-67). Aplica D-68. |
| Solicitado | Asignado | Administrador | Se asigna **completa** a un usuario del departamento activo. |
| Asignado | En curso | Encargado o administrador | Confirmación simple. |
| En curso | Pendiente | Encargado o administrador | **Motivo obligatorio.** El programador lo ve. |
| Pendiente | En curso | Encargado o administrador | Confirmación simple. |
| En curso | Finalizado | Encargado o administrador | **Todos los elementos solicitados (el proyecto nuevo, si hay, y cada tarjeta) deben existir en el inventario y estar vinculados.** Si faltan, un diálogo bloquea y los lista (D-59); la base también lo rechaza. |
| Finalizado | Pendiente | Administrador o encargado | **Reapertura:** motivo obligatorio; queda en el historial quién la reabrió. Mismo encargado; si está inactivo, solo el administrador reabre y asigna. El programador no puede. |
| Asignado / En curso / Pendiente | Asignado (otro encargado) | Administrador | Motivo obligatorio; queda en historial; el nuevo encargado la inicia. |

No se permite finalizar sin haber iniciado, modificar una solicitud cancelada o finalizada (salvo reabrirla), ni saltar estados fuera de esta tabla.

## Ediciones
- **Programador:** edita su solicitud (datos generales, proyecto, tarjetas) en cualquier estado hasta antes de Finalizado. Las **tarjetas ya creadas** en el inventario y el **proyecto ya creado** quedan bloqueados para él: no los puede quitar ni cambiar; esos cambios pasan por el DBA. La base de datos solo le permite cambiar el estado a Cancelado (el trigger lo comprueba con su rol, D-109); y el DBA no puede devolver una solicitud a Asignado, que es reasignar y solo lo hace el administrador.
- **Encargado y administrador:** modifican el estado, los datos generales, las tarjetas y las Notas, y crean los elementos. Los demás DBA no escriben en la solicitud (D-97).
- Cada edición queda en el historial (evento `editada`). Si la hizo el programador después de la asignación, el detalle muestra la etiqueta **"Editada después de asignar"**, porque no hay notificaciones (D-10).
- La solicitud lleva un **número de versión**: si dos personas editan a la vez, la segunda recibe "La solicitud cambió, recarga" en lugar de pisar el cambio.
- Al editar o modificar una solicitud con tarjetas ya creadas, los elementos creados en el inventario no se modifican de forma automática.

## Elementos e inventario
1. **Al enviar**, en una sola transacción, se guarda la solicitud ("Solicitado") con sus tarjetas y, si el proyecto es nuevo, su nombre como texto. **No se crea nada en el inventario.**
2. **Al ejecutarla**, el encargado crea **manualmente** cada elemento en su módulo del inventario: primero el proyecto nuevo, si hay, y luego cada servicio. Hay dos rutas:
   - **Ruta A:** en el detalle de la solicitud (En curso), cada tarjeta y el proyecto nuevo tienen su botón **"Crear en el inventario"**, que abre el alta ya ligada a esa solicitud y a esa tarjeta.
   - **Ruta B:** el alta desde el inventario pregunta **"¿Fue creada/o para cumplir con una solicitud?"** (solo para proyecto y servicios). Con **Sí**, se elige la solicitud (solo las En curso de las que el usuario es encargado; el administrador, cualquiera En curso) y luego la tarjeta "Sin crear" del mismo tipo; el *motivo de creación* se llena solo. Con **No**, el motivo es opcional. También pregunta **"¿El servicio se encuentra activo?"** (Activo o Inactivo).
3. Para crear algo que el programador no pidió, el encargado agrega antes la tarjeta a la solicitud.
4. Al crear el proyecto nuevo, el formulario trae la dependencia y el área prellenadas con el texto de la solicitud; el DBA crea ahí las que falten en el catálogo. La solicitud conserva su texto original.
5. En el detalle, la tabla **Elementos solicitados** muestra para cada uno si está *Sin crear* o *Creado* (con enlace al registro). El proyecto nuevo aparece como una fila derivada, no como tarjeta.
6. **Al finalizar**, se valida que todos existan; no se activa ni se cambia nada de forma automática.
7. **Al cancelar**, el sistema busca los servicios y el proyecto nuevo ya creados y vinculados, y aplica D-68: su vencimiento se fija al **día siguiente** (la base exige al menos un día después de hoy; si ya vencían ese día o antes, no se tocan; si vencían después, se reemplaza y el valor anterior queda en el historial), con la nota "La solicitud de creación del programador fue cancelada", y aparecen en "Servicios por vencer" con la etiqueta "Solicitud cancelada". Los cambios los firma **quien cancela**, no un usuario «Sistema» (D-93). El proyecto nuevo no se afecta si otra solicitud vigente lo usa. Solo aplica a Activos e Inactivos, no a Eliminados. Lo aplica NestJS en la misma transacción de la cancelación.
8. Los servidores virtuales y las IP no se vinculan a la solicitud ni se tocan al cancelar: el DBA las relaciona con el servicio (el servicio se aloja en una VM, la VM tiene una IP) y el programador las ve a través de él.

## Vencimiento y alertas
Cada proyecto, servicio, servidor virtual, IP y VLAN puede tener una **fecha de vencimiento** (D-92); si no la tiene, es indefinido. La fecha se elige en un calendario; la web bloquea el primer mes y la base exige que sea al menos un día posterior a hoy cuando se guarda o se cambia (un registro ya vencido se puede seguir editando y restaurando). No hay duración en meses ni un conteo que empiece al finalizar la solicitud, y reabrir no toca ninguna fecha. El Inicio del DBA y del administrador muestra **"Servicios por vencer"** al final (solo dentro del sistema, sin notificaciones), ordenada por cercanía, con los vencidos primero y cuatro colores: 2 meses a 1 mes verde pastel (#B0E4CC), 1 mes a 2 semanas verde claro (#DCEBE4), 2 semanas a 3 días amarillo, 3 días o vencido rojo pastel (#F8D9D6). El programador no la ve. Ver D-60, D-87 y D-92.

## Notas e historial
- **Comentarios adicionales:** campo de texto de la solicitud que llena el programador.
- **Notas:** campo interno de la solicitud, para el departamento. No hay hilo de comentarios (D-87). Quien necesite algo de otro DBA se lo dice directamente o lo deja en Notas.
- **Historial de la solicitud** (`historial_solicitud`, lo escribe NestJS): cada creación, edición, asignación, reasignación, cambio de estado, reapertura, creación de un elemento y cancelación, con usuario, fecha y hora, estado anterior y nuevo, y motivo o detalle. No se puede editar ni borrar.
- **Historial del inventario** (`historial_cambios`, lo escriben los triggers): una fila por campo modificado; es interno del departamento.

## Visibilidad
- **Administrador:** todas las solicitudes (todas, sin asignar, filtradas, archivo), con estatus, encargado, Notas e historial.
- **DBA:** en sus listados y en su Inicio, solo las que tiene asignadas (Asignadas a mí, En curso y pendientes, y su archivo). Una solicitud ajena solo se abre desde el servicio o el proyecto que se creó para ella, en solo lectura.
- **Programador:** solo las que él creó, con su información relacionada (estatus, encargado, proyecto, servicios, VM e IP a través de cada servicio) y el historial de estados con el motivo de pendiente. No ve las Notas ni los servicios por vencer. La base de datos lo aplica con permisos por columna y seguridad por fila (D-97).

## Fase posterior
Colaboradores o apoyo: el encargado podrá añadir a otros usuarios a la solicitud (HU-39).
