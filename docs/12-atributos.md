# 12 — Atributos por entidad
 
**Estado: v1.3, atributos cerrados (D-42, D-79, D-82 a D-98)** — 3 de diciembre de 2026. D-89 confirmó todo lo marcado *(propuesta)*: ya es decisión, aunque se conserve la marca para saber de dónde salió cada campo. Cubre **todas las entidades**: Proyecto y Solicitud (con sus tablas de apoyo), Servicio (aplicación, API y base de datos), Servidor virtual, Host físico, IP, VLAN, Red, Usuario y los catálogos, además de los campos comunes del inventario. Los campos salen de lo que muestran las pantallas y de las fuentes de `10-fuentes-de-datos.md`. Lo marcado **(propuesta)** nació como sugerencia y quedó confirmado en P-81 (D-89). Los campos de API siguen siendo provisionales (D-77); los de Red y VLAN quedaron definidos en D-83 con el *forti*, y los niveles de obligatoriedad (P-19) se aceptaron tal como se propusieron (D-83). **Cambios de v1.1 (D-87):** la solicitud pide solo proyecto y servicios; el vínculo es la tarjeta con `servicio_id`; VM, IP, host, red y VLAN ya no llevan origen de solicitud; la solicitud lleva `notas`, `version` y los textos de dependencia, área y proyecto; desaparece la tabla de comentarios. **Cambios de v1.3 (base de datos física, D-91 a D-98):** sin columnas `nombre_normalizado` (D-91); la vigencia es solo `fecha_vencimiento` (D-92); sin usuario «Sistema» (D-93); sin `programador_id` en la solicitud (D-94); el servicio y su extensión son 1 : 1 (D-95). El esquema SQL que implementa este documento está en `db/01_esquema.sql`.
 
## Convenciones de este documento
- **Nombres:** todo en `snake_case`, como `num_oficio`, en tablas, columnas y valores de lista, tanto en Prisma como en PostgreSQL (D-82): hay lugares donde camelCase no se puede usar y así queda un solo estilo. Las llaves foráneas terminan en `_id`.
- **Llena:** **P** = programador · **D** = usuario del departamento · **A** = administrador · **S** = sistema (automático, por la aplicación o por un trigger de la base).
- **Ve P:** si el programador ve el campo en "Mis solicitudes".
- **Tipos:** `entero` (`integer`; autoincremental cuando es id), `texto(n)` (`varchar(n)`) con longitud máxima, `texto largo`, `fecha` (`date`), `fecha-hora` (`timestamptz`; la zona de referencia es America/Mazatlan, D-90), `enum` (tipo `enum` de PostgreSQL), **FK** (llave foránea). Las direcciones IP y los segmentos CIDR son `texto` con `CHECK` de formato (D-98).
- **Unicidad:** "único entre no eliminados" es un índice único parcial (`WHERE eliminado_en IS NULL`) sobre la función de normalización de la base, no sobre una columna (D-91): `normalizar_texto()` (sin mayúsculas, acentos, espacios, guiones ni guiones bajos) para proyecto, servicio, dependencia, área, forti y catálogos; `normalizar_nombre()` (conserva los guiones) para servidor virtual, host físico, VLAN y red.
 
## Campos comunes de auditoría
Todas las entidades de negocio llevan estos campos, además del historial detallado que generan los triggers en `historial_cambios` (D-84, sección siguiente). **Los fija la base de datos**, no la aplicación: un trigger llena `creado_*` al insertar y `actualizado_*` y `eliminado_*` al modificar, con el usuario de la transacción (D-96).
 
| Atributo | Tipo | Oblig. | Llena | Notas |
|---|---|:-:|:-:|---|
| `creado_en` | fecha-hora | Sí | S | |
| `creado_por_id` | FK → Usuario | Sí | S | |
| `actualizado_en` | fecha-hora | Sí | S | Cubre "Última Actualización" de la fuente B (P-15). |
| `actualizado_por_id` | FK → Usuario | Sí | S | La interfaz muestra solo esta última actualización; el detalle está en el historial (D-62). Los cambios automáticos (por ejemplo, el efecto de cancelar una solicitud) los firma **quien ejecuta la acción** (D-93). |
| `eliminado_en` | fecha-hora | No | S | Vacío = registro vigente. Con valor = **Eliminado** (eliminación lógica). |
| `eliminado_por_id` | FK → Usuario | No | S | |
 
## Historial de cambios del inventario: tabla `historial_cambios` *(D-84, D-88)*
Una sola tabla central, **solo para agregar** (nadie la actualiza ni la borra, RNF-AUD-02; ningún rol de base de datos tiene `INSERT`, `UPDATE` ni `DELETE` sobre ella, D-97), con **una fila por cada campo modificado**. La llenan los triggers de PostgreSQL (D-14), que son `SECURITY DEFINER`: comparan el registro antes y después y escriben el cambio; NestJS fija con `set_config` el usuario, la solicitud, la acción y la nota de la transacción, y el trigger rechaza la escritura si no hay usuario. Cubre proyecto, servicios y sus extensiones, respaldo, servidor virtual, host físico, IP, VLAN, red, forti, usuario, catálogos y `servicio_relacion`. Del usuario no se registran `contrasena_hash`, `intentos_fallidos` ni `ultimo_acceso_en`. El historial de las solicitudes es otra tabla (`historial_solicitud`, D-15).
 
| Atributo | Tipo | Oblig. | Llena | Notas |
|---|---|:-:|:-:|---|
| `id` | entero grande (`bigint`) | Sí | S | |
| `cambio_id` | uuid | Sí | S | Agrupa los campos que cambiaron en un mismo guardado (por ejemplo, servicio y extensión). |
| `tabla` | texto(50) | Sí | S | Nombre de la tabla, en `snake_case` (por ejemplo `servidor_virtual`). |
| `registro_id` | entero | Sí | S | Id del registro modificado. No es llave foránea real porque apunta a varias tablas. |
| `accion` | enum | Sí | S | `crear`, `editar`, `activar`, `inactivar`, `eliminar`, `restaurar` o `importar`. |
| `campo` | texto(80) | No | S | Vacío en `crear` y en `eliminar` y `restaurar` (que guardan una sola fila de encabezado). |
| `valor_anterior` | texto | No | S | En la baja de un valor de catálogo o de una fila de `servicio_relacion` guarda la fila completa. |
| `valor_nuevo` | texto | No | S | En las llaves foráneas se guarda el id y la pantalla lo muestra como nombre al leerlo. |
| `usuario_id` | FK → Usuario | Sí | S | Quien hizo el cambio, siempre una persona (D-93). |
| `solicitud_id` | FK → Solicitud | No | S | Si el cambio es por una solicitud: la cancelación (D-68) o un alta vinculada. |
| `nota` | texto largo | No | S / D | Nota o motivo; en `restaurar` es el **motivo obligatorio** (D-87, lo exige la base). También sirve para "La solicitud de creación del programador fue cancelada". |
| `fecha` | fecha-hora | Sí | S | |
 
Índice por (`tabla`, `registro_id`, `fecha`). Las tablas conservan `creado_*`, `actualizado_*` y `eliminado_*` porque los listados los muestran y filtran por ellos; el detalle de cada cambio vive solo aquí.
 
## Estado de registro del inventario
Proyecto, Servicio, Servidor virtual, IP, VLAN y los demás elementos del inventario comparten este `enum` (D-57). Es el único estado del registro (D-86 quitó el "estado operativo" y el "ambiente"); es distinto del estado de la **solicitud**.
 
| Valor | Significado |
|---|---|
| `activo` | Vigente y en funcionamiento. |
| `inactivo` | Creado, pero todavía no levantado o fuera de operación; puede volver a `activo`. |
 
**Eliminado** no es un valor del `enum`: lo indica `eliminado_en` (el registro se muestra sin círculo y con la fila sombreada). Cualquier usuario del departamento cambia entre `activo` e `inactivo`; el programador no.
 
## Campos de origen, vigencia y notas
Se reparten así (D-87, D-92):
 
| Grupo | Lo llevan | Campos |
|---|---|---|
| **Origen** | Proyecto y servicios (aplicación, API, base de datos) | `motivo_creacion`. La solicitud de origen del servicio se obtiene de su **tarjeta** (`elemento_solicitado.servicio_id`); la del proyecto, de `proyecto.solicitud_origen_id`. |
| **Vigencia** | Proyecto, servicios, servidores virtuales, IP y VLAN (y la tarjeta, mientras es una solicitud) | `fecha_vencimiento`. **No** la llevan el host físico ni la red (D-85). |
| **Notas** | Todos los elementos del inventario | `notas`. |
 
| Atributo | Tipo | Oblig. | Llena | Notas |
|---|---|:-:|:-:|---|
| `motivo_creacion` | texto largo | No | S / D | Con solicitud: se llena solo (por ejemplo, "Creada para cumplir con la solicitud SOL-2026-0022"). Sin solicitud: texto libre opcional. |
| `fecha_vencimiento` | fecha | No | P / D | **Vacía = indefinido.** Con valor, el día en que vence. Se elige en un calendario con la opción "Indefinido" (D-92); la web bloquea el primer mes y la base exige que, al guardarla o cambiarla, sea **al menos un día posterior a hoy** (trigger: lo ya vencido se puede seguir editando y restaurando). Alimenta "Servicios por vencer" (D-60). Sustituye a `tiempo_actividad`, `duracion_meses` e `inicio_conteo_en`, que ya no existen. |
| `notas` | texto largo | No | D / S | El sistema puede agregar líneas con fecha sin borrar lo escrito (D-69). |
 
**Regla de cancelación (D-68, D-87, D-92, D-93).** La aplica NestJS. Cuando una solicitud pasa a `cancelado`, para cada servicio con una tarjeta vinculada a esa solicitud y para el proyecto con `solicitud_origen_id` igual a ella, con `eliminado_en` vacío y estado `activo` o `inactivo`: `fecha_vencimiento` se fija en el **día siguiente** a la cancelación (si ya vence ese día o antes, no se toca; si vence después, se reemplaza y el valor anterior queda en el historial) y se agrega a `notas` "La solicitud de creación del programador fue cancelada". Todo en la misma transacción y firmado por quien cancela. Un proyecto usado por otra solicitud vigente no se afecta. **Los servidores virtuales y las IP no se tocan.**
 
---
 
## Proyecto
 
| Atributo | Tipo | Oblig. | Llena | Ve P | Validación / notas |
|---|---|:-:|:-:|:-:|---|
| `id` | entero | Sí | S | Sí | Autoincremental. Con `nombre`, lo único que el programador ve del proyecto (D-97). |
| `nombre` | texto(150) | Sí | D | Sí | Se captura con datalist. **Único** entre proyectos no eliminados, con `normalizar_texto()` (índice parcial sobre la expresión; sin columna aparte, D-91). Sirve también para la búsqueda del datalist y para el aviso de duplicados. |
| `descripcion` | texto largo | No | D | No | **(propuesta)** |
| `dependencia_id` | FK → Dependencia | Sí | D | No | Al crearse para una solicitud, el formulario la trae prellenada con el texto de la solicitud y el DBA la crea en el catálogo si falta. |
| `area_id` | FK → Área | No | D | No | Igual que la dependencia. Debe pertenecer a la dependencia elegida (lo valida la base). |
| `estado` | enum estado de registro | Sí | D | No | `activo` o `inactivo` (D-57). |
| `solicitud_origen_id` | FK → Solicitud | No | S / D | No | Se llena al crear el proyecto para cumplir una solicitud (D-87). Permite ir a la solicitud en solo lectura y aplicar D-68. |
| *Origen, vigencia y notas* | — | — | — | No | Campos de la sección anterior. |
| *Auditoría* | — | — | S | No | Campos comunes. |
 
**Reglas**
1. Las sugerencias de la solicitud muestran los proyectos existentes (activos e inactivos), nunca los eliminados. Un proyecto nuevo pedido por una solicitud **no existe** en el inventario hasta que el encargado lo crea manualmente (D-58, D-87).
2. Si el texto escrito coincide con un nombre existente al normalizarlo (`normalizar_texto()`) pero no exactamente con su `nombre`, se muestra "¿Quisiste decir …?" y se ofrece el proyecto existente (al programador solo se le permite seleccionarlo, D-90). Como la normalización es única, no se puede crear un duplicado.
3. Al crear el proyecto nuevo, el encargado lo vincula a la solicitud: se llenan `proyecto.solicitud_origen_id` y `solicitud.proyecto_id`.
4. Al cancelar la solicitud de origen, el proyecto recibe el trato de D-68 **solo si ninguna otra solicitud vigente lo usa**.
 
---
 
## Solicitud
 
| Atributo | Tipo | Oblig. | Llena | Ve P | Validación / notas |
|---|---|:-:|:-:|:-:|---|
| `id` | entero | Sí | S | No | Autoincremental. |
| `folio` | texto(20) | Sí | S | Sí | **(propuesta)** Identificador legible y único, por ejemplo `SOL-2026-0001`, con consecutivo por año; se asigna con una función de la base (`siguiente_folio()`) y un contador dentro de la transacción para que dos solicitudes simultáneas no repitan folio. Se conserva toda la vida de la solicitud. |
| `num_oficio` | texto(50) | Sí | P | Sí | Formato libre (letras, dígitos, guiones y diagonales). Sin unicidad (P-21). |
| `fecha_oficio` | fecha | No | P | Sí | **(propuesta)** Fecha del oficio, que el formato pedía como "Fecha". La fecha de registro es `creado_en`. |
| `proyecto_id` | FK → Proyecto | Cond. | P / D | Sí | Obligatorio si se elige un proyecto existente. Si el proyecto es nuevo, se llena cuando el encargado lo crea. |
| `proyecto_nuevo_nombre` | texto(150) | Cond. | P | Sí | Obligatorio si no se eligió un proyecto existente. |
| `dependencia_id` | FK → Dependencia | Cond. | P | Sí | Se llena cuando el programador elige una dependencia existente. Debe haber `dependencia_id` o `dependencia_texto`. |
| `dependencia_texto` | texto(150) | Cond. | P | Sí | Se llena solo cuando la dependencia escrita no existe; el programador **no** la agrega al catálogo (D-87). Se conserva aunque el DBA cree después la dependencia. |
| `area_id` | FK → Área | No | P | Sí | Dirección o área respectiva. Solo con `dependencia_id`. |
| `area_texto` | texto(150) | No | P | Sí | Igual que `dependencia_texto`. |
| `responsable` | texto(150) | Sí | P | Sí | "Nombre del desarrollador responsable". Se prellena con el nombre del programador y es editable **(propuesta)**. |
| `comentarios_adicionales` | texto largo | No | P | Sí | Máximo 2 000 caracteres. Ahí el programador avisa, por ejemplo, que necesita un servidor nuevo. |
| `clave_envio` | uuid | No | Sistema | Dato técnico (D-136): la web la genera por captura para que un reintento no cree otra solicitud. No se muestra. |
| `notas` | texto largo | No | D | No | Notas internas del encargado y del administrador (D-87). Sustituyen al hilo de comentarios. Sus cambios quedan en el historial de la solicitud. La base no deja leerlas al programador (permiso por columna, D-97). |
| `estado` | enum estado de solicitud | Sí | S | Sí | `solicitado`, `asignado`, `en_curso`, `pendiente`, `finalizado`, `cancelado`. Inicia en `solicitado`; las transiciones las valida la base (D-96). |
| `asignado_a_id` | FK → Usuario | Cond. | D (admin) | Sí, como "encargado" | Obligatorio desde `asignado` en adelante. Debe ser un usuario del departamento activo (lo valida la base). |
| `cerrada_en` | fecha-hora | No | S | Sí | Cuándo se finalizó o canceló. Se limpia si la solicitud se reabre. Facilita las consultas del archivo. Lo fija la base. |
| `version` | entero | Sí | S | No | Número de versión: cada edición lo incrementa (la base) y la edición con una versión vieja se rechaza ("La solicitud cambió, recarga"). Evita pisar cambios simultáneos del programador y del DBA. |
| *Auditoría* | — | — | S | No | Campos comunes. `creado_en` es la fecha de la solicitud y **`creado_por_id` es el programador que la creó** (D-94; ya no existe `programador_id`). |
 
La etiqueta **"Editada después de asignar"** no es un campo: se calcula desde el historial (hay un evento `editada` del programador posterior a la última asignación o reasignación).
 
**Reglas**
1. Debe incluir al menos una tarjeta (servicio solicitado); la base lo exige al confirmar la transacción.
2. El programador edita o cancela su solicitud en cualquier estado **hasta antes de Finalizado** (D-87). Las tarjetas con `servicio_id` y el proyecto ya creado quedan bloqueados para él. La base solo le deja cambiar el estado a `cancelado`.
3. El encargado y el administrador modifican los datos generales, las tarjetas y las `notas`, cambian el estado, crean los elementos y reabren; los demás DBA no (la base permite escribir solo al encargado y al administrador, D-97).
4. Los cambios de estado siguen `04-flujo-solicitudes.md`, incluida la **reapertura** (`finalizado` → `pendiente`, con el mismo encargado). El motivo de "pendiente", de reasignación, de reapertura y de cancelación se guarda en el historial, no en la solicitud.
5. Para pasar a `finalizado`, cada tarjeta debe tener `servicio_id` y, si el proyecto era nuevo, la solicitud debe tener `proyecto_id` (lo exige la base).
6. Las solicitudes **no se eliminan**, solo se cancelan **(propuesta)**. Para ellas no se usa `eliminado_en`.
 
---
 
## Tablas de apoyo
 
### Elemento solicitado (tarjeta)
Un servicio pedido dentro de una solicitud. **No es un registro del inventario** (D-58). Es la relación entre la solicitud y el servicio que se crea para cumplirla (D-87).
 
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | entero | Sí | |
| `solicitud_id` | FK → Solicitud | Sí | |
| `tipo` | enum | Sí | `aplicacion`, `api` o `base_datos`. Al vincular el servicio, el tipo de la tarjeta debe ser el del servicio (lo valida la base). |
| `nombre` | texto(150) | Sí | Nombre solicitado. En una base de datos es el único dato obligatorio (D-65). |
| `datos_solicitados` | JSON | No | Lo que el programador capturó para ese tipo; los campos exactos son los de la extensión del servicio. En base de datos incluye si dejó el resto en manos del DBA. |
| `fecha_vencimiento` | fecha | No | La que el programador eligió en el calendario; vacía = indefinido (D-92). Misma regla de la sección de vigencia. |
| `servicio_id` | FK → Servicio | No | **Único.** Vacío mientras la tarjeta está "Sin crear"; al crearse el servicio apunta a él. Es la relación solicitud–servicio. |
| `retirado_en` | fecha-hora | No | **(propuesta)** Si el programador, el encargado o el administrador quitan una tarjeta "Sin crear", se marca como retirada (no se borra); el retiro queda en el historial de la solicitud. |
 
El proyecto nuevo **no es una tarjeta**: lo guarda la solicitud (`proyecto_nuevo_nombre`) y el detalle lo muestra como una fila derivada, "Sin crear" o "Creado".
 
### Dependencia
Catálogo propio, en lugar de texto libre. **El programador no agrega valores** (D-87); lo hacen los usuarios del departamento.
 
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | entero | Sí | Autoincremental. |
| `nombre` | texto(150) | Sí | Se captura con datalist; un valor nuevo se agrega al catálogo solo si lo escribe un usuario del departamento. **Único** con `normalizar_texto()` (D-91). |
| `activo` | booleano | Sí | Un valor desactivado ya no se sugiere, pero se conserva en los registros que lo usan. Al desactivar una dependencia se desactivan sus áreas (D-82; lo hace un trigger). |
 
### Área
Catálogo dependiente de la dependencia.
 
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | entero | Sí | Autoincremental. |
| `dependencia_id` | FK → Dependencia | Sí | Cada área pertenece a una dependencia (D-82, P-50). |
| `nombre` | texto(150) | Sí | Datalist filtrado por la dependencia elegida. **Único dentro de la dependencia** con `normalizar_texto()`. |
| `activo` | booleano | Sí | |
 
### Historial de solicitud
Una fila por cada evento. La escribe NestJS (D-15), con el usuario de la transacción; la base solo deja al programador registrar `creada`, `editada` y `cancelada` en sus propias solicitudes (D-97). La pestaña "Historial" del detalle muestra: fecha y hora, usuario, evento, estado anterior, estado nuevo y motivo o detalle.
 
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | entero | Sí | |
| `solicitud_id` | FK → Solicitud | Sí | |
| `evento` | enum | Sí | `creada`, `editada`, `asignada`, `reasignada`, `cambio_estado`, `reabierta`, `elemento_creado`, `cancelada`. Los cambios de `notas` y el retiro de tarjetas se registran como `editada` con su detalle. |
| `estado_anterior` | enum estado de solicitud | No | |
| `estado_nuevo` | enum estado de solicitud | No | |
| `asignado_anterior_id` | FK → Usuario | No | En asignaciones y reasignaciones. |
| `asignado_nuevo_id` | FK → Usuario | No | |
| `motivo` | texto largo | Cond. | Obligatorio al pasar a `pendiente`, al reasignar, al reabrir, cuando cancela el departamento y cuando cancela el programador desde `asignado`; opcional si cancela el programador en `solicitado` (P-54, D-87). |
| `detalle` | texto | No | Por ejemplo, "Base de datos bd_inventarios vinculada a la tarjeta 2". |
| `usuario_id` | FK → Usuario | Sí | Quién hizo el cambio. |
| `fecha` | fecha-hora | Sí | |
 
D-87 retira la tabla de comentarios internos (`comentario_solicitud`): el departamento usa el campo `notas` de la solicitud.
 
---
 
## Servicio (aplicación, API y base de datos)
Un **servicio** es la tabla común; cada tipo tiene su **extensión** con los campos propios (D-28, `05-modelo-de-datos.md`). **Todo servicio tiene exactamente una extensión (1 : 1, D-95)**: el servicio y su extensión se crean en una misma transacción y la base rechaza el servicio sin extensión. Llevan además los campos de estado, origen, vigencia, notas y auditoría de las secciones anteriores.
 
### Tabla `servicio` (campos comunes)
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | Autoincremental. |
| `tipo` | enum | Sí | D | `aplicacion`, `api` o `base_datos`. No cambia después del alta (lo impide la base). |
| `nombre` | texto(150) | Sí | D | Único dentro de su tipo y proyecto entre registros no eliminados, con `normalizar_texto()` **(propuesta)**. |
| `proyecto_id` | FK → Proyecto | Sí | D | El proyecto es obligatorio (RF-SRV-01). Datalist con búsqueda por letra (D-41). |
| `criticidad_id` | FK → Criticidad | No | D | Catálogo. Se muestra como texto sencillo (D-64). |
| `servidor_virtual_id` | FK → Servidor virtual | No | D | Un servicio está en una sola VM; vacío para Serverless o PaaS (D-29). Es lo que el programador ve como su VM e IP. |
| `estado` | enum estado de registro | Sí | D | `activo` o `inactivo` (D-57). |
| *Origen, vigencia y notas* · *Auditoría* | — | — | — | Campos comunes. El servicio **no** lleva llave a la solicitud: se obtiene de su tarjeta. |
 
### Extensión `aplicacion`
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `servicio_id` | FK → Servicio | Sí | S | Llave primaria y foránea (1 : 1). |
| `tipo_componente_id` | FK → Tipo de componente | No | D | Catálogo. |
| `arquitectura_id` | FK → Arquitectura | No | D | Catálogo. |
| `despliegue_id` | FK → Despliegue | No | D | Catálogo (Contenedores, Standalone, Serverless, PaaS). |
| `lenguaje_framework` | texto(100) | No | D | Datalist con valores ya registrados. |
| `version_lenguaje` | texto(30) | No | D | Texto libre: admite puntos (`2.5`) y otros formatos (H-06). |
| `repositorio` | texto(200) | No | D | Formato `Grupo/Repositorio`. |
| `es_propia` | booleano | No | D | "Aplicación propia" (Sí o No): si la desarrolló el departamento. Viene de la fuente A (P-73). |
| `propietario` | texto(150) | No | D | "Propietario o líder técnico" (fuente B). Texto libre con datalist de los ya registrados. Si el servicio nació de una solicitud, se prellena con su `responsable` y se puede editar (D-83). |
| `host_fqdn` | texto(255) | No | D | Dirección o dominio con el que se accede a la aplicación (fuente B). Acepta nombres, no solo IP (F-06). |
 
### Extensión `api` *(campos provisionales, D-77)*
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `servicio_id` | FK → Servicio | Sí | S | Llave primaria y foránea. |
| `estilo_id` | FK → Estilo de la API | No | D | Catálogo editable (D-81): REST, SOAP, GraphQL, gRPC, etc. |
| `version_api` | texto(30) | No | D | Por ejemplo `v2`. |
| `despliegue_id` | FK → Despliegue | No | D | Catálogo. |
| `lenguaje_framework` | texto(100) | No | D | |
| `version_lenguaje` | texto(30) | No | D | |
| `repositorio` | texto(200) | No | D | Formato `Grupo/Repositorio`. |
| `propietario` | texto(150) | No | D | Igual que en la aplicación: se prellena con el `responsable` de la solicitud de origen y se puede editar; sin solicitud se escribe a mano (D-83). |
 
Se descartaron `url_base` y `documentacion_url` (D-83): no había una diferencia clara frente al repositorio y al `host_fqdn`.
 
### Extensión `base_datos`
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `servicio_id` | FK → Servicio | Sí | S | Llave primaria y foránea. |
| `motor` | texto(50) | No | D / P | Datalist con los motores ya registrados (PostgreSQL, MySQL, SQL Server...). |
| `version` | texto(30) | No | D / P | Texto libre (`14.9`, `2019`). |
| `en_contenedor` | booleano | No | D | "Contenedor" Sí o No. |
| `ruta_servidor` | texto(255) | No | D | Ruta dentro del servidor (por ejemplo `/var/lib/postgresql/14/main`). |
| `estado_respaldo_id` | FK → Estado de respaldo | No | D | Catálogo: Sí, No, Próximo a respaldar. Los respaldos concretos van en la tabla siguiente (P-17, D-82). Se captura a mano (D-85). |
| `puerto` | texto(20) | No | D / P | Un número o varios (por ejemplo `5432`). Texto libre por ahora (H-06, P-72). |
| `usuario_bd` | texto(100) | No | D / P | Solo el nombre de usuario; **nunca** se guarda una contraseña (RF-SRV-05, P-22). |
 
En la solicitud de una base de datos solo el nombre es obligatorio (D-65); el resto lo llena el DBA al crearla.
 
Los datalists de `lenguaje_framework` (aplicación y API) y `motor` (base de datos) toman sus sugerencias de la función `sugerencias_texto()` de la base, que solo acepta esos campos (D-97): así el programador recibe valores sin poder leer el inventario.

**Qué entidades devuelven sugerencias y quién las pide (HT-07, D-110):** el DBA y el administrador piden todas: proyecto, dependencia, área (siempre con su dependencia), forti, tipo de componente, arquitectura, estilo de API, despliegue, criticidad, sistema operativo, versión de Docker, versión de Compose, estado de respaldo, tipo de asignación de IP, red, VLAN, host físico, servidor virtual, `lenguaje_framework` y `motor`. El programador solo pide proyecto (id y nombre), dependencia, área, `lenguaje_framework` y `motor`. Quedan para H5: nombre de servicio, IP y propietario.
 
### Respaldo de base de datos: tabla `respaldo_base_datos` *(D-82)*
Una base de datos puede tener **uno o varios** respaldos (P-17). Cada respaldo lleva los campos de auditoría y eliminación lógica.
 
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | |
| `base_datos_id` | FK → Servicio (base de datos) | Sí | S | |
| `nombre` | texto(150) | No | D | "Nombre del respaldo". |
| `ubicacion` | texto(255) | No | D | Servidor o IP donde se guarda. |
| `ruta` | texto(255) | No | D | Por ejemplo `E:\Respaldos`. |
| `frecuencia` | texto(50) | No | D | Diario, semanal, etc. (aceptada, D-83). |
| `notas` | texto largo | No | D | Aceptada (D-83). |
 
### Relaciones entre servicios: tabla `servicio_relacion`
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | entero | Sí | |
| `origen_id` | FK → Servicio | Sí | Quien consume o consulta: una **aplicación** o una **API** (nunca una base de datos). |
| `destino_id` | FK → Servicio | Sí | Una aplicación o una API (**consume**) o una base de datos (**consulta**). |
 
Único por (`origen_id`, `destino_id`). No hay auto-relación (un servicio no se relaciona consigo mismo). Reglas (D-80), que valida un trigger (D-88): una aplicación consume aplicaciones y APIs y consulta bases de datos; una API consume APIs y aplicaciones y consulta bases de datos; una base de datos **no consume ni consulta** a nadie: solo es consultada. "Consumida por" y "Consultada por" se calculan al revés y no se editan. Al eliminar lógicamente un servicio, las relaciones no se borran: dejan de mostrarse mientras alguno de los dos extremos esté eliminado (D-76, P-70). Al editar "Consume" o "Consulta" **las filas se borran de verdad** y cada alta o baja queda en `historial_cambios` (la baja guarda el valor anterior; D-98).
 
---
 
## Servidor virtual
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | |
| `nombre` | texto(150) | Sí | D | Único entre no eliminados con `normalizar_nombre()` **(propuesta)**. |
| `cpu` | entero | No | D | Mayor que 0. |
| `memoria_gb` | decimal(8,2) | No | D | |
| `num_discos` | entero | No | D | |
| `espacio_disco_gb` | decimal(10,2) | No | D | Se guarda el total del servidor (D-85). |
| `sistema_operativo_id` | FK → Sistema operativo | No | D | Catálogo abierto: un valor nuevo se agrega a la lista, solo por el departamento (D-85). |
| `version_docker_id` | FK → Versión de Docker | No | D | Catálogo abierto; valor predeterminado `20.10.18`, admite `N/A`. |
| `version_compose_id` | FK → Versión de Docker Compose | No | D | Catálogo abierto; predeterminado `2.11.0`, admite `N/A`. |
| `host_fisico_id` | FK → Host físico | Sí | D | |
| `ip_id` | FK → IP | No | D | **Única**: una IP en una sola VM (D-30; la base impide que quede también en un host). Solo se sugieren IP libres de tipo servidor virtual. Al eliminar lógicamente la VM, se vacía y la IP queda libre (el cambio queda en el historial). |
| `migrar_nube` | booleano | Sí | D | Predeterminado No (D-32). |
| `convertir_contenedor` | booleano | Sí | D | Predeterminado No (D-32). |
| `estado` | enum estado de registro | Sí | D | |
| *Vigencia y notas* · *Auditoría* | — | — | — | Campos comunes. **`fecha_vencimiento`** opcional (D-92). **No** lleva origen de solicitud. |
 
## Host físico
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | |
| `nombre` | texto(255) | Sí | D | Nombre o dominio (acepta nombres, no solo IP; F-06). Único entre no eliminados con `normalizar_nombre()`. |
| `descripcion` | texto(255) | No | D | |
| `ip_id` | FK → IP | No | D | **Única**; solo IP libres de tipo host físico. Al eliminar el host, se vacía y la IP queda libre. |
| `ubicacion` | texto(150) | No | D | Sala, rack o sitio donde está el equipo (aceptada, D-83). |
| `estado` | enum estado de registro | Sí | D | |
| *Notas* · *Auditoría* | — | — | — | Sin vigencia (D-85) y sin origen de solicitud. |
 
## IP
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | La dirección no es la llave: cambia con el tiempo (H-02). |
| `direccion` | texto(15) | Sí | D | IPv4 válida (`a.b.c.d`, cada parte de 0 a 255; `CHECK` con `es_ipv4()`). **Única** entre registros no eliminados (índice parcial). |
| `vlan_id` | FK → VLAN | Sí | D | Datalist con búsqueda por letra, por nombre de la VLAN. |
| `nombre` | texto(150) | No | D | Describe a quién o a qué pertenece; en usuarios e impresoras es lo único que se guarda (D-34). |
| `tipo_asignacion_id` | FK → Tipo de asignación | Sí | D | Catálogo ampliable: servidor virtual, host físico, usuario, impresora, otro (D-40). |
| `estado` | enum estado de registro | Sí | D | |
| *Vigencia y notas* · *Auditoría* | — | — | — | Con `fecha_vencimiento` opcional (D-92). Sin origen de solicitud (D-87). |
 
**"Asignada a" no se guarda en la IP**: se calcula mirando qué servidor virtual o host físico la tiene en su `ip_id`. Regla: si el tipo es servidor virtual o host físico, la IP debe estar ligada a un equipo de ese tipo; si no lo está, el registro queda con el campo pendiente "Asignada a" (RF-INV-10).
 
## VLAN *(D-81, D-83)*
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | |
| `nombre` | texto(150) | Sí | D | **Identifica la VLAN** (D-81): texto libre, sin número aparte, porque los nombres que se usarán no se conocen y probablemente no sean numéricos. **Único** entre no eliminadas con `normalizar_nombre()` **(propuesta)**. |
| `red_id` | FK → Red | Sí | D | |
| `forti_id` | FK → Forti | Sí | D | El forti al que pertenece (D-83). Obligatorio es una propuesta (el usuario lo describió como fundamental); se puede bajar a esperado. **(Propuesta)** Avisar, sin bloquear, si no coincide con el forti de su red. |
| `descripcion` | texto(255) | No | D | |
| `segmento_cidr` | texto(18) | No | D | Por ejemplo `192.0.2.0/24` (`CHECK` con `es_cidr_ipv4()`). Esperado. Permite avisar si una IP no cae dentro del segmento de su VLAN (D-83). |
| `puerta_enlace` | texto(15) | No | D | Dirección de la puerta de enlace (*gateway*), IPv4 válida (D-83). |
| `estado` | enum estado de registro | Sí | D | |
| *Vigencia y notas* · *Auditoría* | — | — | — | Con `fecha_vencimiento` opcional (D-92). Sin origen de solicitud. |
 
## Red *(D-83)*
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | |
| `nombre` | texto(150) | Sí | D | Único entre no eliminadas con `normalizar_nombre()`. |
| `forti_id` | FK → Forti | Sí | D | El forti al que pertenece (D-83). Obligatorio es una propuesta; se puede bajar a esperado. |
| `descripcion` | texto(255) | No | D | |
| `segmento_cidr` | texto(18) | No | D | Rango general de la red, si lo manejan así (D-83). |
| `estado` | enum estado de registro | Sí | D | |
| *Notas* · *Auditoría* | — | — | — | Sin vigencia (D-85) y sin origen de solicitud. |
 
## Forti *(D-83)*
Equipo Fortinet que organiza las redes y las VLAN. Por ahora solo guarda su nombre; más adelante se agregarán los datos de los equipos Fortinet. Tiene la misma forma que un catálogo (D-44, D-71), se mantiene desde Catálogos, en el grupo *Red*, y, como el resto de catálogos, solo se elimina si ninguna red ni VLAN lo usa; en otro caso se desactiva (D-90).
 
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | entero | Sí | |
| `nombre` | texto(150) | Sí | Por ejemplo, el nombre del equipo. **Único** con `normalizar_texto()` (D-91). |
| `activo` | booleano | Sí | Un forti desactivado ya no se sugiere, pero se conserva en las redes y VLAN que lo usan. |
 
---
 
## Usuario
| Atributo | Tipo | Oblig. | Llena | Validación / notas |
|---|---|:-:|:-:|---|
| `id` | entero | Sí | S | |
| `nombre_completo` | texto(150) | Sí | A | |
| `usuario` | texto(50) | Sí | A | Con el que se inicia sesión. **Único**. Cada usuario puede cambiar el suyo desde Mi cuenta; el administrador no cambia el de otras personas (P-66, D-82, D-85). |
| `contrasena_hash` | texto | Sí | S | Hash argon2id con sal (RNF-SEG-01, D-88). Nunca se muestra ni se exporta; ningún rol de base de datos puede leerlo salvo el de inicio de sesión (D-97). |
| `rol` | enum | Sí | A | `programador`, `trabajador` (en la interfaz, DBA) o `administrador`. |
| `activo` | booleano | Sí | A | Un usuario desactivado conserva historial y solicitudes (RF-AUT-05). No se puede desactivar con solicitudes vigentes asignadas (RF-AUT-08; lo impide también la base). |
| `debe_cambiar_contrasena` | booleano | Sí | S | Verdadero tras definir una contraseña inicial o temporal. |
| `intentos_fallidos` / `bloqueado_hasta` | entero / fecha-hora | No | S | Bloqueo de 15 minutos tras 5 intentos fallidos (RNF-SEG-07, D-88). |
| `ultimo_acceso_en` | fecha-hora | No | S | |
| `dependencia_id` | FK → Dependencia | No | A | Para prellenar la dependencia en las solicitudes de un programador (aceptada, D-83). |
| *Auditoría* | — | — | S | Campos comunes. Los usuarios **no se eliminan**: se desactivan. **A** = administrador. |
 
**No existe un usuario «Sistema»** (D-93): los cambios automáticos los firma quien ejecuta la acción. El primer administrador se crea con la semilla (`db/04_semilla.sql`), sin una contraseña válida, y existe un script de recuperación que la define (D-88, HT-18).
 
### Sesión: tabla `sesion` *(D-88)*
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | texto | Sí | El **hash** del token de la cookie, no el token. |
| `usuario_id` | FK → Usuario | Sí | |
| `creada_en` | fecha-hora | Sí | |
| `ultima_actividad_en` | fecha-hora | Sí | Se actualiza en cada petición; la sesión expira a los 60 minutos de inactividad. **Sin índice** (así el `UPDATE` es HOT, D-98). |
| `expira_en` | fecha-hora | Sí | **Sin índice** por la misma razón. Una tarea de NestJS borra las sesiones expiradas. |
 
La tabla se crea con `fillfactor` 70. No lleva auditoría ni historial.
 
---
 
## Catálogos
Cada lista de valores es una tabla con la misma forma (D-44, D-71). Un valor en uso **no se elimina**: se desactiva. Uno que ningún registro usa (En uso = 0) sí se puede borrar de verdad, con confirmación y con el cambio en `historial_cambios`; las llaves foráneas a catálogos usan `ON DELETE RESTRICT` como protección (D-90).
 
| Atributo | Tipo | Oblig. | Notas |
|---|---|:-:|---|
| `id` | entero | Sí | |
| `nombre` | texto(150) | Sí | **Único** dentro de su catálogo con `normalizar_texto()` ("Ese valor ya existe", D-91). |
| `activo` | booleano | Sí | Un valor desactivado ya no se sugiere, pero se conserva donde ya se usó. |
 
El número de registros que usan cada valor (columna "En uso") **se calcula**, no se guarda.
 
| Catálogo | Lo usan |
|---|---|
| Tipo de componente (sin "Base de Datos" ni "API / Microservicio", D-89) | Aplicación |
| Arquitectura | Aplicación |
| Estilo de la API | API |
| Despliegue | Aplicación, API |
| Criticidad | Servicio |
| Sistema operativo | Servidor virtual |
| Versión de Docker · Versión de Docker Compose | Servidor virtual |
| Estado de respaldo | Base de datos |
| Tipo de asignación de IP | IP |
| Forti (tabla con su propio campo, grupo *Red*) | Red, VLAN |
| Dependencia | Proyecto, Solicitud, Área |
| Área (con `dependencia_id`) | Proyecto, Solicitud |
 
**Todos los catálogos se comportan igual** (D-89): no hay "cerrados" ni "abiertos". El DBA y el administrador agregan, renombran, desactivan y activan valores desde Catálogos ("eliminar" un valor en uso es desactivar, D-71; uno sin uso se puede borrar de verdad, D-90), y en un datalist de catálogo pueden escribir un valor nuevo que se agrega, con aviso de parecido. **El programador nunca agrega ni cambia valores** (D-87). Valores iniciales: `10-fuentes-de-datos.md` (sección Catálogos), **sin** Estado operativo, Ambiente ni Migración de BD (D-86, D-32); la semilla `db/04_semilla.sql` los carga.
 
---
 
## Lo que ve el programador
El programador solo consulta sus solicitudes (D-03, D-39, D-43). De ellas ve: el **folio**, los datos generales, el **nombre** y el **tipo** de cada tarjeta con su estado (*Sin crear* o *Creado*), el **encargado** y, a través de cada servicio creado, su **servidor virtual** y su **IP**. No ve las `notas`, el inventario general, el historial de cambios ni los servicios por vencer. La base de datos lo aplica (D-97): permisos por columna (de `proyecto` solo `id` y `nombre`; de servicio, VM e IP solo las columnas que se muestran) y seguridad por fila (solo sus solicitudes y lo ligado a ellas).
 
## Registros incompletos (RF-INV-10)
Un registro tiene "campos pendientes" cuando le falta algún campo marcado como *esperado* para su tipo. Se **calcula** al consultar y no se guarda. Los campos esperados quedaron definidos (P-19, D-83) y son los de la lista siguiente; los obligatorios son los marcados "Sí" en las tablas, y todo lo demás puede quedar vacío sin marca (se muestra "No aplica" en lugar de guardar ese texto; F-05).
 
### Campos esperados por entidad (D-83)
| Entidad | Campos esperados |
|---|---|
| Proyecto | `area_id` |
| Servicio | `criticidad_id` (y `servidor_virtual_id` cuando el despliegue es Contenedores o Standalone, propuesta) |
| Aplicación | `tipo_componente_id`, `arquitectura_id`, `despliegue_id`, `lenguaje_framework`, `es_propia`, `propietario`, `host_fqdn` |
| API | `estilo_id`, `version_api`, `despliegue_id`, `lenguaje_framework`, `propietario` |
| Base de datos | `motor`, `version`, `en_contenedor`, `puerto`, `estado_respaldo_id` |
| Respaldo | `nombre`, `ubicacion`, `ruta` |
| Servidor virtual | `cpu`, `memoria_gb`, `sistema_operativo_id`, `ip_id` |
| Host físico | `descripcion`, `ip_id` |
| IP | `nombre` |
| VLAN | `segmento_cidr` |
| Red y Forti | ninguno (`forti_id` es obligatorio) |
 
---
 
## Preguntas de este documento
Ver `decisiones.md`: P-79 a P-82 se cerraron en D-89. No quedan preguntas abiertas (P-80, P-83 y P-84 se cerraron en D-90; las claves foráneas a catálogos usan `ON DELETE RESTRICT`). El diagrama de tablas, con los niveles de cada campo, está en la página «Modelo de datos del inventario» y debe actualizarse con D-87 y D-91 a D-95.
 