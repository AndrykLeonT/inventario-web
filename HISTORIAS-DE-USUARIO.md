# Historias de usuario

Formato: **Como** [rol] **quiero** [acción] **para** [beneficio]. Cada historia termina con una línea de control: **Prior.** (**M** imprescindible, **D** deseable), **Tam.** (**S** menos de 1 día, **M** de 1 a 3 días, **L** de 3 a 5 días), **Hito** (ver `BACKLOG.md`) y **Cubre** (requisitos y decisiones que implementa).

Roles: **Programador**, **Trabajador** (usuario del departamento sin permisos de administración; en la interfaz, DBA) y **Administrador**. "Usuario del departamento" = trabajador o administrador. "Encargado" = el DBA al que está asignada una solicitud.

Este archivo y `BACKLOG.md` son la fuente para programar. Los detalles viven en `docs/`: reglas de negocio, roles y flujo (`reglas-de-negocio.md`), atributos (`12-atributos.md`) y decisiones (`decisiones.md`), y el esquema de la base está en `db/`. No quedan preguntas abiertas.

Los códigos `RF-`/`RNF-` de las líneas «Cubre» vienen de un documento de requisitos que no está en el repositorio (queda como archivo de consulta): son solo referencia y no hace falta consultarlos, porque los criterios de aceptación de cada historia bastan. Los códigos `D-nn` están en `docs/decisiones.md`.

*Versión 1.1 del 3 de diciembre de 2026. Ajustada a la base de datos ya escrita (D-91 a D-98): el vencimiento es una fecha elegida en un calendario (D-92: desaparecen el tiempo de actividad en meses, el conteo desde la finalización y la regla "no se reinicia al reabrir"), no existe el usuario «Sistema» (D-93), el esquema se cambia con SQL nuevo en `db/` y `prisma db pull` (D-98) y los permisos se validan también en la base (D-97). Se reescribieron HU-46 y HU-47 y se corrigieron HU-08, HU-10, HU-19, HU-21, HU-30, HU-38, HU-42 y las historias técnicas HT-02, HT-05, HT-06, HT-10, HT-16, HT-17, HT-19, HT-20 y HT-21; se agregó HT-27. Versión 1.0 (2 de diciembre): nueva HU-54, HU-45 pasa de "servicio" a "registro" y las historias técnicas HT-22 a HT-26.*

## Definición de terminado (aplica a todas)
- Se cumplen todos los criterios de aceptación.
- Los permisos se validan en NestJS y en la base de datos (roles y RLS, D-97), y hay al menos una prueba que confirma que un rol no autorizado recibe un rechazo.
- Toda petición, lecturas incluidas, pasa por el helper de transacción, que asume el rol del usuario (`SET LOCAL ROLE`); toda escritura al inventario fija usuario, solicitud y acción con `set_config` y queda en el historial.
- Se respeta la eliminación lógica (nada se borra físicamente).
- Los cambios al esquema van en SQL nuevo en `db/`; se vuelve a correr `db/05_pruebas.sql` completo y luego `prisma db pull` (D-98). No se usa `prisma migrate dev`.
- Textos de la interfaz en español; mensajes de error claros; confirmación antes de eliminar o cancelar y aviso breve tras guardar.
- `pnpm verify` (lint, formato, tipos y pruebas) pasa.
- Si la historia cambia una decisión, se actualiza `docs/decisiones.md`.
- Se marca la tarea en `BACKLOG.md`.

## Épicas y hitos
| Épica | Historias | Hito |
|---|---|---|
| E1 · Autenticación y usuarios | HU-01 a HU-04 | H2 |
| E2 · Catálogos y captura | HU-05, HU-06, HU-48 | H3 |
| E3 · Inventario de infraestructura | HU-07 a HU-10 | H4 |
| E4 · Proyectos y servicios | HU-11 a HU-19, HU-44, HU-45, HU-49, HU-50, HU-52 | H4 a H7 |
| E5 · Solicitudes del programador | HU-20 a HU-25, HU-40 | H6 |
| E6 · Gestión de solicitudes | HU-26 a HU-34, HU-42, HU-47, HU-53, HU-54 | H7 |
| E7 · Vigencia de los servicios e Inicio | HU-43, HU-46, HU-51 | H8 |
| E8 · Salidas | HU-35 a HU-38, HU-41 | H8 y H9 |
| Fase posterior | HU-39 | — |

---

## E1 · Autenticación y usuarios

### HU-01 · Iniciar y cerrar sesión
**Como** usuario **quiero** iniciar sesión con mi usuario y contraseña **para** acceder a las funciones de mi rol.
- Con credenciales válidas entro a la pantalla inicial de mi rol.
- Con credenciales inválidas veo un mensaje genérico (sin indicar si falló el usuario o la contraseña).
- Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.
- La sesión expira tras 60 minutos de inactividad y puedo cerrarla manualmente.
- Un usuario desactivado no puede iniciar sesión.

Prior. M · Tam. M · Hito H2 · Cubre: RF-AUT-01, RF-AUT-05, RNF-SEG-04, RNF-SEG-07, RNF-SEG-09

### HU-02 · Navegación restringida por rol
**Como** sistema **quiero** limitar pantallas y datos según el rol **para** que nadie acceda a lo que no le corresponde.
- El programador solo ve "Nueva solicitud", "Mis solicitudes" y "Mi cuenta".
- Al iniciar sesión, cada rol llega a su pantalla inicial (el programador a "Mis solicitudes"; el DBA y el administrador a su Inicio).
- Los usuarios del departamento ven el inventario y sus solicitudes; el administrador además ve la bandeja general.
- En el grupo Administración del menú, el DBA ve "Catálogos" e "Importar"; el administrador ve además "Usuarios".
- Entrar por URL a una pantalla o dato no permitido devuelve un rechazo, no la información, y se muestra la pantalla "Acceso denegado" ("No tienes acceso a esta pantalla") con un botón para volver a mi pantalla inicial.

Prior. M · Tam. S · Hito H2 · Cubre: RF-AUT-02, RF-AUT-06, RF-AUT-07, RF-INF-07, RNF-SEG-02, D-71, D-75, D-87

### HU-03 · Gestionar usuarios
**Como** administrador **quiero** crear, editar y desactivar usuarios y restablecer contraseñas **para** controlar quién usa el sistema.
- Veo un listado con búsqueda por nombre o usuario y filtros de rol y estado.
- Al crear un usuario escribo su nombre completo, su usuario, elijo su rol (programador, DBA o administrador; cada opción explica lo que puede hacer) y defino una contraseña inicial de al menos 10 caracteres, con una letra y un número.
- Al editar puedo cambiar el nombre y el rol; el nombre de usuario lo cambia cada persona desde Mi cuenta (D-82). Desde ahí o desde el listado puedo restablecer la contraseña (defino una temporal) y desactivar o activar la cuenta.
- Un usuario desactivado no puede iniciar sesión, pero su historial y sus solicitudes se conservan.
- Si el usuario tiene solicitudes vigentes asignadas, el diálogo de desactivar me avisa y no me deja continuar hasta reasignarlas.

Prior. M · Tam. M · Hito H2 · Cubre: RF-AUT-03, RF-AUT-05, RF-AUT-08, RF-AUT-09, D-72, D-82

### HU-04 · Mi cuenta
**Como** usuario **quiero** cambiar mi contraseña y mi nombre de usuario **para** mantener mi cuenta segura y reconocible.
- Para cambiar la contraseña escribo la actual y la nueva dos veces; la nueva cumple 10 caracteres, una letra y un número.
- Si entré con una contraseña inicial o temporal, el sistema me obliga a cambiarla antes de continuar.
- Puedo cambiar mi nombre de usuario; debe seguir siendo único. El administrador no cambia el de otras personas.

Prior. M · Tam. S · Hito H2 · Cubre: RF-AUT-04, RF-AUT-09, RF-AUT-10, D-82, D-85

---

## E2 · Catálogos y captura

### HU-05 · Mantener catálogos
**Como** usuario del departamento **quiero** consultar y ampliar los catálogos (tipo de componente, despliegue, arquitectura, estilo de la API, criticidad, SO, versiones de Docker y Compose, estado de respaldo, tipo de asignación de IP, forti, dependencias y áreas) desde una sola pantalla **para** que los datos sean consistentes.
- Entro por Administración › Catálogos y elijo la lista en un selector lateral agrupado (Servicios y aplicaciones, Servidores, Red y Organización).
- Cada lista muestra el valor, cuántos registros lo usan, su estado y las acciones; puedo buscar y filtrar por estado.
- Puedo agregar un valor nuevo (si ya existe, se me avisa), renombrarlo, desactivarlo y volver a activarlo. Solo puedo eliminarlo de verdad si ningún registro lo usa (En uso = 0); el botón Eliminar no está disponible si está en uso, y pide confirmación. Una dependencia con áreas no se puede eliminar.
- Al desactivar un valor en uso, el diálogo me dice cuántos registros lo usan; seguirán mostrándolo, pero ya no se sugerirá en registros nuevos.
- Al renombrarlo, el nombre nuevo se ve en los registros que lo usan.
- Solo el departamento agrega valores: el programador nunca.

Prior. M · Tam. M · Hito H3 · Cubre: RF-CAT-01, RF-CAT-02, RF-CAT-03, RF-CAT-05, RF-CAT-06, D-35, D-40, D-44, D-71, D-85, D-87, D-89, D-90

### HU-48 · Dependencias y áreas
**Como** usuario del departamento **quiero** mantener las dependencias y sus áreas **para** que las solicitudes y los proyectos usen siempre los mismos nombres.
- En Dependencias veo cuántas áreas tiene cada una y un enlace "Ver áreas".
- En Áreas puedo filtrar por dependencia; al agregar un área elijo su dependencia, con sugerencias por letra.
- Al desactivar una dependencia que tiene áreas, el diálogo me avisa que sus áreas se desactivan con ella.

Prior. M · Tam. S · Hito H3 · Cubre: RF-CAT-07, D-71, D-82

### HU-06 · Datalist con sugerencias
**Como** usuario **quiero** que los campos de texto me sugieran valores ya registrados mientras escribo **para** capturar más rápido y sin variantes.
- Las sugerencias se actualizan con cada letra que escribo y aparecen en un recuadro debajo del campo (por ejemplo, al escribir "Sistema de b" veo "Sistema de becas"); no distinguen mayúsculas, espacios ni acentos.
- Si termino de escribir sin elegir una opción (Enter, Tab o paso a otro campo) y lo escrito se parece a un registro existente, veo el aviso de posible duplicado con la opción de ver el existente (si soy programador, solo puedo seleccionarlo).
- En un datalist de catálogo, si soy del departamento, puedo escribir un valor que no está en la lista y se agrega (con aviso de parecido). Si soy programador, lo que no existe queda como texto en mi solicitud.
- Aplica a cualquier campo de texto que busque coincidencias con registros ya existentes.
- Es un componente reutilizable: lo usan todos los formularios posteriores.

Prior. M · Tam. M · Hito H3 · Cubre: RF-CAT-03, RF-CAT-04, RNF-USA-05, D-41, D-87, D-90

---

## E3 · Inventario de infraestructura

### HU-07 · Redes y VLANs
**Como** usuario del departamento **quiero** registrar redes y las VLANs que derivan de ellas **para** organizar las IP.
- Una VLAN pertenece a una red y se identifica por su nombre (texto libre, sin número; D-81).
- Cada red y cada VLAN indica el forti al que pertenece (D-83).
- Desde una red veo sus VLANs, y desde una VLAN sus IP.

Prior. M · Tam. M · Hito H4 · Cubre: RF-INV-01, RF-INF-06, RF-INF-07, D-23, D-37, D-83

### HU-08 · Direcciones IP
**Como** usuario del departamento **quiero** registrar IP con su VLAN, nombre y tipo de asignación **para** saber qué está usado y por quién.
- La dirección se valida con formato IPv4 y no puede repetirse entre las vigentes.
- El tipo de asignación es VM, host físico, usuario, impresora u otro; en usuario e impresora el nombre describe a quién pertenece.
- Puedo filtrar por VLAN, tipo de asignación y si está libre o asignada.
- El alta incluye la pregunta de actividad de HU-44 y el campo Notas. La fecha de vencimiento de HU-46 se agrega en el hito H8 (hasta entonces la IP nace indefinida, sin fecha). La IP no se pide en solicitudes ni pregunta por una solicitud.

Prior. M · Tam. M · Hito H4 · Cubre: RF-INF-04, RF-INF-05, RF-INV-08, RF-INV-17, RF-INV-26, D-30, D-34, D-40, D-87

### HU-09 · Hosts físicos
**Como** usuario del departamento **quiero** registrar hosts físicos con nombre o dominio, descripción, IP y ubicación **para** saber dónde corren las VMs.
- La IP elegida debe ser de tipo host físico y no estar asignada a otro equipo.
- Desde un host veo sus VMs.
- Al eliminar el host se libera su IP.

Prior. M · Tam. S · Hito H4 · Cubre: RF-INF-01, RF-INF-07, RF-INF-08, RF-INV-08, D-31, D-37, D-83

### HU-10 · Servidores virtuales
**Como** usuario del departamento **quiero** registrar VMs con sus recursos, su host físico y su IP **para** controlar la infraestructura.
- Una VM tiene una sola IP, y esa IP no puede estar en otro equipo.
- Incluye las banderas "Migrar a Nube" y "Convertir a contenedor".
- Desde una VM veo los servicios que aloja.
- Al eliminar la VM se libera su IP; al restaurarla hay que elegir una IP otra vez.
- La VM no se pide en solicitudes: la relaciono con los servicios. Su fecha de vencimiento (HU-46, hito H8) es opcional.

Prior. M · Tam. M · Hito H4 · Cubre: RF-INF-02, RF-INF-03, RF-INF-08, RF-INV-08, D-29, D-30, D-32, D-87

---

## E4 · Proyectos y servicios

### HU-11 · Proyectos
**Como** usuario del departamento **quiero** registrar proyectos con su dependencia y área **para** agrupar los servicios de un sistema.
- Al escribir el nombre veo sugerencias de proyectos existentes; si termino de escribir sin elegir ninguna y el nombre se parece a uno existente, veo un aviso de posible duplicado con la opción de ver el existente (HU-06).
- Desde un proyecto veo sus servicios y sus solicitudes.
- Si lo creo para una solicitud (HU-44, hito H7), el formulario trae la dependencia y el área prellenadas con el texto de la solicitud; si no existen en el catálogo, las creo ahí mismo.

Prior. M · Tam. M · Hito H5 · Cubre: RF-PRY-01, RF-PRY-02, RF-PRY-03, D-24, D-33, D-41, D-87

### HU-12 · Servicios: aplicaciones y APIs
**Como** usuario del departamento **quiero** registrar aplicaciones y APIs de un proyecto **para** saber qué está desplegado y dónde.
- El proyecto es obligatorio; la VM es opcional (Serverless/PaaS quedan sin VM).
- Una aplicación también guarda si es propia, su propietario o líder técnico y su host o FQDN.
- Un servicio está en una sola VM.
- El servicio y su extensión (aplicación o API) se crean en una sola transacción.

Prior. M · Tam. M · Hito H5 · Cubre: RF-INV-01, RF-SRV-01, RF-SRV-02, RNF-DAT-05, D-24, D-29, D-80

### HU-49 · Editar un registro del inventario
**Como** usuario del departamento **quiero** editar cualquier registro con el mismo formulario del alta **para** corregir o completar sus datos.
- Entro por el botón Editar del detalle y veo el formulario con los datos cargados.
- La solicitud de origen se muestra como nota y no se puede cambiar.
- Al guardar veo "Cambios guardados" y el cambio queda en el historial.
- Aplica a los nueve tipos del inventario (proyecto, aplicación, API, base de datos, VM, host, IP, VLAN y red), incluidos los de H4.

Prior. M · Tam. M · Hito H5 · Cubre: RF-INV-23, RF-INV-25, D-76

### HU-50 · API: alta, detalle, edición y eliminación
**Como** usuario del departamento **quiero** dar de alta, consultar, editar y eliminar APIs **para** llevar su inventario como el de las aplicaciones y las bases de datos.
- El alta pide nombre y proyecto; además estilo (del catálogo) y versión de la API, despliegue, criticidad, lenguaje, repositorio y servidor virtual (campos por definir).
- En Relaciones elijo las bases de datos que consulta y veo qué aplicaciones la consumen.
- Al eliminarla, el diálogo me avisa qué aplicaciones la consumen.

Prior. M · Tam. M · Hito H5 · Cubre: RF-SRV-06, RF-INV-23, RF-INV-24, D-77

### HU-13 · Servicios de base de datos
**Como** usuario del departamento **quiero** registrar bases de datos como servicios con sus datos propios (motor, versión, puerto, contenedor, ruta, usuario) y sus respaldos **para** tener el inventario de BD unificado con el resto.
- Una BD es un servicio con la especialidad de base de datos.
- Puede tener uno o varios respaldos (nombre, ubicación, ruta, frecuencia y notas cada uno).
- Nunca se guarda una contraseña.

Prior. M · Tam. M · Hito H5 · Cubre: RF-SRV-03, RF-SRV-05, D-28, D-82, D-83, RNF-SEG-06

### HU-14 · Dependencias entre servicios
**Como** usuario del departamento **quiero** registrar qué aplicaciones y APIs consumen a otras y qué bases de datos consultan **para** conocer el impacto de un cambio.
- Una aplicación o una API puede consumir una o varias aplicaciones y APIs, y consultar una o varias bases de datos.
- Una base de datos no consume ni consulta nada: solo la consultan aplicaciones y APIs.
- Desde cada servicio veo de qué depende (*Consume*, *Consulta*) y quién depende de él (*Consumida por*, *Consultada por*); estas últimas son solo de lectura.

Prior. M · Tam. S · Hito H5 · Cubre: RF-SRV-04, D-28, D-80

### HU-15 · Eliminación lógica y restauración
**Como** usuario del departamento **quiero** eliminar y restaurar registros sin perder nada **para** mantener limpio el inventario sin perder historial.
- Se pide confirmación antes de eliminar.
- Lo eliminado deja de aparecer en listados y datalists, pero conserva su historial; en el listado, con "Mostrar eliminados", se ve con la fila sombreada.
- Cualquier usuario del departamento puede restaurarlo desde el detalle del registro eliminado (botón Restaurar), escribiendo un **motivo obligatorio**. Si su proyecto o su padre está eliminado, el diálogo me pide restaurar primero ese; si ya existe un registro vigente con el mismo valor único (por ejemplo la misma IP), no me deja restaurarlo y me lo dice.
- Si el registro tiene dependientes activos (por ejemplo, un servidor virtual con servicios), un diálogo impide la eliminación y los lista.
- Una aplicación, API o base de datos que otros servicios usan sí se puede eliminar: el diálogo me dice cuáles la usan y que dejarán de mostrar esa relación.
- Al eliminar una VM o un host se libera su IP.
- Aplica a los nueve tipos del inventario, incluidos los de H4.

Prior. M · Tam. M · Hito H5 · Cubre: RF-INV-05, RF-INV-06, RF-INV-14, RF-INV-24, RF-INF-08, D-76, D-87

### HU-45 · Activar o inactivar un registro
**Como** usuario del departamento **quiero** cambiar un registro entre Activo e Inactivo **para** reflejar si ya está en funcionamiento.
- Aplica a cualquier registro del inventario (servicio, proyecto, VM, host, IP, VLAN o red).
- Cualquier usuario del departamento puede hacerlo desde el detalle (botón Marcar como activo o inactivo); el programador no.
- Un diálogo pide confirmar y el cambio queda en el historial de cambios.

Prior. M · Tam. S · Hito H5 · Cubre: RF-INV-18, RF-INV-25, D-57, D-76

### HU-44 · Alta de un elemento con su origen y su estado
**Como** usuario del departamento **quiero** que el formulario de alta me pregunte si el elemento se crea para una solicitud y si está activo **para** dejar bien registrado su origen y su estado.
- Para un **proyecto** o un **servicio**: "¿Fue creada/o para cumplir con una solicitud?". Con Sí elijo la solicitud (solo las En curso de las que soy encargado; el administrador, cualquiera En curso) y luego la tarjeta "Sin crear" del mismo tipo; el elemento queda vinculado y el motivo de creación se llena solo. Con No, el motivo es texto libre y opcional.
- Los demás tipos (VM, IP, host, red, VLAN) no hacen esa pregunta.
- "¿El servicio se encuentra activo?": Sí lo crea Activo; No, Inactivo.
- El campo Notas es opcional y va al final del formulario, como área de texto de ancho completo.
- *Se construye en dos pasos:* **paso 1 (H5)**, el alta con estado y Notas sin la pregunta de origen (módulo de inventario); **paso 2 (H7)**, la pregunta de origen y el vínculo con la tarjeta (módulo de gestión, ruta B).

Prior. M · Tam. M · Hito H5 (paso 1) y H7 (paso 2) · Cubre: RF-INV-16, RF-INV-17, RF-INV-19, RF-INT-08, D-58, D-69, D-70, D-87

### HU-16 · Listados con búsqueda y filtros
**Como** usuario del departamento **quiero** abrir el listado de cada tipo (IP, servicios, VMs, proyectos, hosts, redes, VLANs, solicitudes) y buscar, filtrar, ordenar y paginar **para** encontrar la información rápido.
- Se muestran 12 filas por página y puedo elegir 25, 50, 100 o todas.
- El menú y el encabezado quedan fijos mientras la tabla se desplaza.
- La criticidad (y los demás campos de catálogo como tipo de componente o despliegue) se muestra como texto sencillo, sin recuadro.
- En el listado de solicitudes, un DBA ve las suyas y el administrador todas.
- Las consultas normales responden en menos de 2 segundos.
- Es un componente y un endpoint genéricos que reutilizan todos los listados.

Prior. M · Tam. L · Hito H4 · Cubre: RF-INV-02, RF-INV-20, RF-INV-22, RF-GES-05, RNF-REN-02, RNF-USA-02

### HU-17 · Detalle con relaciones navegables
**Como** usuario del departamento **quiero** ver el detalle de un registro y navegar a sus relaciones (proyecto → servicio → VM → IP → VLAN → red) **para** entender el contexto completo.
- "Actualizado por" muestra solo la última actualización; el resto está en el historial.
- Las Notas aparecen al final, en un recuadro aparte de ancho completo.

Prior. M · Tam. M · Hito H4 · Cubre: RF-INV-03, RF-INV-19, RF-INV-21

### HU-18 · Estado de registro y campos pendientes
**Como** usuario del departamento **quiero** distinguir los registros Activos, Inactivos y Eliminados, y los que tienen campos pendientes, **para** saber qué falta completar o levantar.
- Se muestran con una marca visual (círculo lleno, hueco o sin círculo con fila sombreada) y se pueden filtrar.
- Un registro tiene "campos pendientes" cuando le falta un campo *esperado* de su tipo (lista en `docs/12-atributos.md`); se calcula al consultar, no se guarda.
- Un campo opcional vacío se puede guardar y se muestra como "No aplica".

Prior. M · Tam. S · Hito H4 · Cubre: RF-INV-09, RF-INV-10, D-57

### HU-52 · Ver la solicitud de origen desde un servicio
**Como** usuario del departamento **quiero** abrir, desde un servicio o un proyecto, la solicitud para la que se creó **para** entender quién lo pidió y qué se esperaba de él.
- En el detalle del servicio o del proyecto veo el folio de la solicitud de origen, con un enlace.
- Si no soy el administrador ni el encargado, la solicitud se abre **en solo lectura**: no se modifica, no se reabre y no se vinculan elementos.
- Si el registro se creó sin solicitud, no aparece el enlace.

Prior. M · Tam. S · Hito H7 · Cubre: RF-INV-15, RF-INT-03, D-87

### HU-19 · Historial de cambios
**Como** usuario del departamento **quiero** ver quién cambió qué y cuándo en un registro **para** rastrear modificaciones.
- Muestra fecha, usuario, campo, valor anterior y nuevo; en las restauraciones, el motivo.
- El historial no se puede editar ni borrar.
- Los cambios automáticos (por ejemplo, el efecto de cancelar una solicitud) aparecen firmados por la persona que cancela; no existe un usuario «Sistema» (D-93).

Prior. M · Tam. M · Hito H4 · Cubre: RF-INV-07, RNF-AUD-01 a RNF-AUD-05

---

## E5 · Solicitudes del programador

### HU-20 · Crear solicitud: datos generales y proyecto
**Como** programador **quiero** capturar los datos de mi solicitud y elegir su proyecto **para** pedir lo que necesito.
- Capturo número de oficio, dependencia o entidad solicitante, área, responsable y comentarios adicionales; la fecha, mi usuario y el **folio** se guardan solos.
- El proyecto, la dependencia y el área se eligen con sugerencias por letra. Si no existe lo que necesito, lo escribo y queda como **texto en mi solicitud**: no se crea nada en el catálogo y el DBA decide.
- Si termino de escribir sin elegir ninguna sugerencia y el texto se parece a un proyecto existente, veo un aviso de posible duplicado y puedo seleccionar el existente (HU-06).
- Si necesito un servidor nuevo, lo indico en los comentarios adicionales.

Prior. M · Tam. M · Hito H6 · Cubre: RF-SOL-01, RF-SOL-02, RF-SOL-06, RF-SOL-13, RF-CAT-04, D-41, D-87, D-90

### HU-21 · Crear solicitud: servicios solicitados
**Como** programador **quiero** agregar a una misma solicitud varios servicios (aplicación, API, BD) **para** pedir todo lo de un proyecto de una vez.
- Debe haber al menos un servicio; cada uno es una tarjeta.
- No puedo solicitar servidores virtuales, IP, VLANs, redes ni hosts físicos.
- Puedo indicar la fecha de vencimiento de cada tarjeta en un calendario (o dejarla indefinida); la web bloquea el primer mes y la base exige que sea al menos un día posterior a hoy (D-92).
- En una base de datos solo el nombre es obligatorio; un diálogo me pregunta si necesito llenar el resto o lo dejo en manos del DBA.
- Antes de enviar aparece un mensaje de confirmación para continuar o regresar.
- Al enviar, la solicitud queda en "Solicitado" con sus tarjetas; **no se crea nada en el inventario**. Si algo falla, no se guarda nada.

Prior. M · Tam. L · Hito H6 · Cubre: RF-SOL-01, RF-SOL-03, RF-SOL-04, RF-SOL-07, RF-SOL-09, RF-SOL-11, RF-SOL-12, RF-INT-01, RF-INT-04, RNF-DAT-04, D-87

### HU-22 · Mis solicitudes
**Como** programador **quiero** ver la lista de las solicitudes que he hecho **para** dar seguimiento.
- Solo veo las mías, con folio, estado, fecha, proyecto y encargado.
- Puedo filtrar por estado.

Prior. M · Tam. S · Hito H6 · Cubre: RF-SOL-05

### HU-23 · Detalle de mi solicitud
**Como** programador **quiero** ver el detalle de mi solicitud **para** saber en qué servidor y con qué IP quedó lo que pedí y quién lo atiende.
- Veo estado, encargado, proyecto y cada tarjeta con su estado (*Sin crear* o *Creado*); de cada servicio creado veo su VM y su IP.
- No veo las Notas ni datos de otras solicitudes.
- Si la solicitud se editó después de asignarse, veo mis propios cambios en el historial.

Prior. M · Tam. M · Hito H6 · Cubre: RF-SOL-05, RF-SOL-10, D-39, D-87

### HU-24 · Editar mi solicitud
**Como** programador **quiero** corregir mi solicitud mientras no esté finalizada **para** no tener que crear otra.
- Puedo editarla en cualquier estado hasta antes de Finalizado (y mientras no esté cancelada).
- Las tarjetas ya creadas y el proyecto ya creado quedan bloqueados: no puedo quitarlos ni cambiarlos.
- Si edito después de la asignación, el DBA ve la etiqueta "Editada después de asignar" y el evento en el historial.
- Si alguien más edita al mismo tiempo, veo "La solicitud cambió, recarga" en lugar de pisar su cambio.
- Al editar, los elementos que ya se crearon en el inventario no se modifican de forma automática.

Prior. M · Tam. M · Hito H6 · Cubre: RF-SOL-08, RF-SOL-14, RF-SOL-15, RF-GES-18, RF-INT-05, D-87

### HU-25 · Cancelar mi solicitud
**Como** programador **quiero** cancelar una solicitud que ya no necesito **para** que el departamento no trabaje en ella.
- Puedo cancelarla en cualquier estado hasta antes de Finalizado; se pide confirmación.
- El motivo es opcional en "Solicitado" y obligatorio desde "Asignado".
- Si ya se crearon servicios o el proyecto para ella, el sistema los marca para revisión (HU-47, hito H7; hasta entonces la cancelación no tiene qué marcar porque nada se puede crear).

Prior. M · Tam. S · Hito H6 · Cubre: RF-SOL-08, RF-SOL-09, RF-SOL-16, RF-INT-07, D-87

### HU-40 · Historial de mi solicitud
**Como** programador **quiero** ver el historial de estados de mi solicitud **para** saber cuándo se asignó, cuándo empezó y por qué está pendiente.
- Veo cada cambio de estado con su fecha y, en "pendiente", el motivo.
- No veo las Notas.

Prior. M · Tam. S · Hito H6 · Cubre: RF-SOL-10, D-43

---

## E6 · Gestión de solicitudes

### HU-26 · Bandeja del administrador
**Como** administrador **quiero** ver todas las solicitudes con su estado y encargado **para** organizar el trabajo.
- Puedo filtrar por estado, encargado, programador, proyecto y fechas.
- Las solicitudes en "Solicitado" se distinguen con una barra de color y tienen su vista "Sin asignar" con el botón Asignar.
- Puedo abrir el detalle completo de cualquier solicitud (HU-54).

Prior. M · Tam. M · Hito H7 · Cubre: RF-GES-01, RF-GES-02, RF-GES-10

### HU-27 · Asignar y reasignar
**Como** administrador **quiero** asignar una solicitud completa a un usuario del departamento, y reasignarla si hace falta, **para** repartir la carga.
- Solo puedo elegir usuarios del departamento activos, con su carga actual.
- Al reasignar escribo un motivo; la solicitud vuelve a "Asignado" para el nuevo encargado y queda en el historial.

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-03, RF-GES-04, D-27

### HU-28 · Mis asignaciones
**Como** trabajador **quiero** ver las solicitudes que me asignaron **para** saber qué tengo pendiente.
- "Asignadas a mí" y "En curso y pendientes" (en pestañas), con filtros por estado; también las veo en mi Inicio (HU-51, hito H8).
- Solo veo las mías; las ajenas únicamente desde el servicio que se creó para ellas (HU-52).

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-05, D-87

### HU-54 · Detalle de la solicitud (departamento)
**Como** administrador o DBA encargado **quiero** abrir el detalle de una solicitud con sus datos, sus elementos solicitados, sus Notas y su historial **para** atenderla desde una sola pantalla.
- Veo folio, estado (con insignia de color solo en el encabezado), programador, encargado, datos generales, comentarios adicionales y el proyecto (existente o nuevo).
- Pestañas *Datos y elementos* (tabla "Elementos solicitados" con *Sin crear* o *Creado* y enlace; el proyecto nuevo aparece como una fila derivada) e *Historial* (HU-34). Las Notas aparecen al final, en un recuadro aparte de ancho completo.
- Si el programador editó después de la asignación, veo la etiqueta "Editada después de asignar".
- El administrador abre el detalle de cualquier solicitud; el DBA, el de las que tiene asignadas. Una solicitud ajena se abre solo desde un servicio o proyecto (HU-52), en solo lectura y sin acciones.
- Las acciones que se ofrecen (iniciar, dejar pendiente, finalizar, cancelar, reabrir, crear elementos, modificar, asignar) dependen del estado, del rol y de si soy el encargado.

Prior. M · Tam. M · Hito H7 · Cubre: RF-GES-10, RF-GES-16, RF-SOL-15, RF-INT-03, D-67, D-70, D-87

### HU-29 · Cambiar el estado de una solicitud
**Como** encargado (o administrador) **quiero** iniciar, dejar pendiente, retomar y finalizar una solicitud **para** reflejar su avance.
- Solo se permiten las transiciones de `docs/reglas-de-negocio.md`.
- Dejar pendiente exige un motivo y el programador lo ve.
- Cada cambio queda en el historial de la solicitud.
- La finalización con sus validaciones se completa en HU-30.

Prior. M · Tam. M · Hito H7 · Cubre: RF-GES-06, RF-GES-08

### HU-30 · Crear los elementos solicitados y finalizar
**Como** encargado **quiero** crear en el inventario los elementos que pidió el programador y finalizar la solicitud **para** dejar todo registrado.
- En el detalle veo el proyecto nuevo (si hay) y cada tarjeta como "Sin crear" o "Creado" (con enlace), y la acción "Crear en el inventario", que me lleva al formulario de alta ya ligado a la solicitud y a esa tarjeta (ruta A).
- También puedo crearlos desde el inventario eligiendo la solicitud y la tarjeta (ruta B, HU-44).
- Relaciono cada servicio con su VM, y la VM con su IP, por los medios normales del inventario.
- Si intento finalizar con elementos sin crear, un diálogo me los lista y no me deja continuar.
- Con todo creado, confirmo la finalización; finalizar no modifica ninguna fecha de vencimiento (D-92).
- Finalizar no activa ni cambia nada por sí mismo.

Prior. M · Tam. L · Hito H7 · Cubre: RF-INT-02, RF-INT-03, RF-INT-06, RF-INT-08, RF-GES-14, RF-GES-16, RNF-DAT-04, D-59, D-87

### HU-53 · Modificar la solicitud (encargado y administrador)
**Como** encargado o administrador **quiero** corregir los datos generales y las tarjetas de una solicitud **para** arreglar errores o agregar lo que falta pedir.
- Puedo editar los datos generales (por ejemplo, un número de oficio mal escrito) y agregar una tarjeta o retirar una "Sin crear".
- Para crear algo que el programador no pidió, agrego antes la tarjeta.
- Los cambios quedan en el historial; si dos personas editan a la vez, la segunda recibe "La solicitud cambió, recarga".
- Al modificar una solicitud con tarjetas ya creadas, los elementos creados no se modifican de forma automática.
- Los demás DBA no pueden hacerlo.

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-17, RF-GES-18, RF-INT-05, D-87

### HU-31 · Notas de la solicitud
**Como** encargado o administrador **quiero** dejar notas en la solicitud **para** registrar lo que el departamento necesita recordar.
- La solicitud tiene un campo Notas de texto largo, de uso interno; el programador no lo ve.
- Los cambios al campo quedan en el historial de la solicitud.
- No hay hilo de comentarios: entre DBA se comunican directamente y lo que haga falta se deja en Notas.

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-19, D-39, D-87

### HU-32 · Cancelar una solicitud (administrador o encargado)
**Como** administrador o DBA encargado **quiero** cancelar una solicitud en cualquier estado no final **para** cerrar lo que ya no procede.
- Debo escribir un motivo; el diálogo solo pide eso y no muestra el efecto sobre los elementos ya creados.
- El efecto sobre lo ya creado ocurre de forma automática (HU-47).
- Los demás DBA no pueden cancelarla.

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-13, D-67, D-68, D-87

### HU-47 · Efecto de cancelar sobre lo ya creado
**Como** usuario del departamento **quiero** que, al cancelarse una solicitud, el sistema marque lo que ya se creó para ella **para** decidir qué hacer con esos servicios.
- Aplica cuando la cancela el programador, el encargado o el administrador.
- Se buscan los servicios con tarjeta vinculada y el proyecto nuevo creado para la solicitud, Activos o Inactivos (no los Eliminados). Los servidores virtuales y las IP no se tocan.
- A cada uno se le fija como fecha de vencimiento el día siguiente (zona horaria America/Mazatlan) y recibe en Notas la línea "La solicitud de creación del programador fue cancelada".
- Aparecen arriba en "Servicios por vencer" con la etiqueta "Solicitud cancelada" (la sección se construye en HU-43, hito H8).
- Un vencimiento futuro previo se reemplaza y el valor anterior queda en el historial; si ya vence ese día o antes, no se toca; un proyecto usado por otra solicitud vigente no se afecta.
- Ocurre en la misma transacción de la cancelación, sin aviso previo en el diálogo, y los cambios los firma quien cancela (D-93).

Prior. M · Tam. M · Hito H7 · Cubre: RF-INT-07, RF-VIG-06, RNF-AUD-04, D-68, D-87, D-92, D-93

### HU-33 · Archivo de solicitudes
**Como** usuario **quiero** consultar las solicitudes finalizadas y canceladas **para** tener el histórico.
- Cada rol ve las suyas; el administrador ve todas.
- Se puede filtrar por estado, encargado, programador, proyecto y fecha de cierre.

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-09, RF-GES-10

### HU-34 · Historial de una solicitud
**Como** encargado o administrador **quiero** ver el historial de una solicitud **para** saber qué pasó con ella.
- Cada evento muestra fecha y hora, usuario, evento, estado anterior, estado nuevo y motivo o detalle.
- Incluye asignaciones, reasignaciones, pendientes, ediciones (también las del programador), reaperturas y la creación de elementos.
- No se puede editar ni borrar.

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-08, RF-SOL-15

### HU-42 · Reabrir una solicitud finalizada
**Como** encargado o administrador **quiero** reabrir una solicitud finalizada **para** atender algo que quedó incompleto.
- Escribo un motivo obligatorio.
- La solicitud vuelve a "Pendiente" con el mismo encargado y el historial guarda quién la reabrió.
- Si el encargado está inactivo, solo el administrador puede reabrirla y debe asignarla a alguien.
- Reabrir no modifica ninguna fecha de vencimiento (D-92).
- El programador y los demás DBA no pueden reabrir.

Prior. M · Tam. S · Hito H7 · Cubre: RF-GES-15, RF-VIG-07, D-61, D-87

---

## E7 · Vigencia de los servicios e Inicio

### HU-46 · Fecha de vencimiento
**Como** usuario del departamento **quiero** indicar la fecha de vencimiento de un proyecto, servicio, servidor virtual, IP o VLAN (o dejarla indefinida) **para** controlar cuándo debe revisarse.
- No aplica al host físico ni a la red.
- Elijo el día en un calendario con la opción "Indefinido"; la web bloquea el primer mes y la base exige que la fecha, al guardarla o cambiarla, sea al menos un día posterior a hoy (D-92). Un registro ya vencido se puede seguir editando.
- Sin fecha, el registro es indefinido.
- Si el proyecto o el servicio se crea para una solicitud, el formulario trae la fecha elegida en la tarjeta (el DBA puede cambiarla; D-92).
- Cualquier usuario del departamento puede modificarla; el cambio queda en el historial.
- Agrega el campo a los formularios, detalles y listados de los cinco tipos (hasta H7 nacen indefinidos; en las tarjetas de la solicitud ya existe desde H6).

Prior. M · Tam. M · Hito H8 · Cubre: RF-VIG-01, RF-VIG-02, RF-VIG-05, D-60, D-85, D-87, D-92

### HU-43 · Servicios por vencer
**Como** usuario del departamento **quiero** ver al final de mi Inicio los servicios próximos a vencer **para** atenderlos a tiempo.
- La sección aparece en el Inicio del DBA y del administrador, dentro del sistema, sin notificaciones.
- Se ordena por cercanía al vencimiento (los vencidos primero) y usa cuatro colores: 2 meses a 1 mes, 1 mes a 2 semanas, 2 semanas a 3 días, 3 días o vencido.
- Las filas afectadas por una cancelación llevan la etiqueta "Solicitud cancelada".
- El programador no la ve.

Prior. M · Tam. M · Hito H8 · Cubre: RF-VIG-03, RF-VIG-04, RF-VIG-06, D-60, D-10

### HU-51 · Inicio del DBA y del administrador
**Como** DBA o administrador **quiero** una pantalla de inicio con mi trabajo del día **para** saber qué atender al entrar.
- Veo tarjetas con mis solicitudes por estado (el administrador, todas) y, al final, "Servicios por vencer" (HU-43).
- El Inicio es distinto del Panel de indicadores (HU-37).
- El contenido exacto se valida contra el diseño.
- Reemplaza la pantalla provisional que el DBA y el administrador ven desde H2.

Prior. M · Tam. S · Hito H8 · Cubre: RF-INI-01, RF-AUT-06, D-60, D-64, D-89

---

## E8 · Salidas

### HU-35 · Exportar inventario
**Como** usuario del departamento **quiero** exportar cualquier listado del inventario a Excel o PDF con los filtros aplicados **para** compartirlo o archivarlo.
- Al elegir "Exportar a Excel" o "Exportar a PDF" un diálogo me dice cuántos registros se exportarán y con qué filtros.
- Al terminar veo "Archivo generado" y el botón "Descargar archivo".
- Si los filtros no dejan registros, el botón Exportar queda deshabilitado y el diálogo me lo explica.
- Una exportación de varios miles de registros termina en un tiempo razonable.

Prior. M · Tam. M · Hito H8 · Cubre: RF-INV-12, RNF-REN-03, D-74

### HU-36 · Exportar solicitudes
**Como** usuario del departamento **quiero** exportar los listados de solicitudes que puedo ver **para** reportar el trabajo.

Prior. M · Tam. S · Hito H8 · Cubre: RF-GES-11

### HU-37 · Panel de indicadores
**Como** usuario del departamento **quiero** ver indicadores del inventario **para** tener un resumen rápido.
- Entro por Inventario › Panel de indicadores.
- Veo tres tarjetas (total de aplicaciones, en contenedores y registros incompletos) y dos gráficas de barras horizontales: aplicaciones por tipo de despliegue y por criticidad.
- Los números se calculan a partir del inventario.

Prior. D · Tam. M · Hito H8 · Cubre: RF-DAS-01, RF-DAS-02, D-73, D-82, D-87

### HU-41 · Indicadores de solicitudes
**Como** administrador **quiero** ver en el panel cuántas solicitudes hay en cada estado y cuántas tiene asignadas cada encargado **para** decidir a quién asignar las nuevas.
- La tarjeta "Solicitudes" solo aparece para el administrador.

Prior. D · Tam. S · Hito H8 · Cubre: RF-DAS-03, D-73

### HU-38 · Importar
**Como** usuario del departamento (DBA o administrador) **quiero** importar registros desde Excel **para** no capturar todo a mano.
- Entro por Administración › Importar y avanzo en tres pasos: Subir archivo, Revisar y Confirmar.
- En el primer paso elijo el archivo y qué voy a importar (proyectos, aplicaciones, APIs, bases de datos, servidores virtuales, hosts físicos, IP, VLANs o redes; cada tipo por separado porque tiene campos distintos); no puedo continuar sin archivo. Cada tipo tiene su plantilla de Excel.
- Los registros padres (el host de una VM, la VLAN de una IP, el proyecto de un servicio) se buscan por nombre normalizado; si no existen, aparecen como problema.
- En Revisar veo cuántas filas se leyeron, cuántas son correctas, cuántas tienen errores, cuántas están duplicadas y cuántas traen valores fuera de las listas, y una tabla con cada problema y sus acciones: Corregir, Omitir fila o, en los valores fuera de lista, Agregar a la lista.
- En Confirmar veo cuántos registros se importarán y cuántas filas se omitirán. Solo se importan las filas correctas; lo importado entra Activo, sin fecha de vencimiento (indefinido) y queda en el historial como "importación".
- Al terminar veo "Importación terminada" con los registros creados.
- El orden de carga recomendado es forti, red, VLAN, IP, host, VM, proyecto y servicios.

Prior. M · Tam. L · Hito H9 · Cubre: RF-INV-11, D-74, D-75, D-78, D-82, D-88, P-67, P-68

---

## Fase posterior

### HU-39 · Colaboradores en una solicitud
**Como** encargado **quiero** añadir a otro usuario como colaborador o apoyo **para** trabajar en equipo.

Prior. M · Tam. — · Hito posterior (después de H7) · Cubre: RF-GES-12

---

## Historias técnicas

| ID | Tarea | Hito | Tam. | Relacionada con |
|---|---|---|---|---|
| HT-01 | Crear el monorepo (pnpm: `apps/web`, `apps/api`, `packages/shared`), lint, formato y scripts. | H0 | S | D-18, D-88, RNF-OPE-01 |
| HT-02 | Backend NestJS + Prisma + PostgreSQL: conexión con la cuenta `app_api` (sin permisos propios, D-97), variables de entorno y script que aplica `db/00` a `db/04`. El esquema entra en HT-16.1. | H0 | S | D-01, D-12, D-13, D-97, D-98, RNF-OPE-02 |
| HT-22 | **Infraestructura de pruebas:** runner de pruebas en API y web, base de datos de pruebas aislada, utilidades para probar el rechazo por rol y un script único `pnpm verify` (lint y pruebas). Hace posible la definición de terminado. | H0 | M | Definición de terminado, RNF-SEG-02 |
| HT-13 | Docker Compose (desarrollo y producción) y proxy con HTTPS: `/` a SvelteKit y `/api` a NestJS bajo un mismo dominio. | H0 | M | D-21, D-88, RNF-SEG-05, RNF-OPE-07 |
| HT-14 | Escribir `docs/07-arquitectura.md` (estructura de carpetas, autenticación, despliegue) y `docs/09-convenciones.md`. Incluye dejar escrito que no se exige alta disponibilidad. | H0 | M | D-88, RNF-OPE-04 |
| HT-16 | Esquema de la base: **el SQL ya está escrito en `db/`** (`snake_case`, triggers, índices parciales). Se carga, se lee con `prisma db pull` y se verifica con `db/05_pruebas.sql`. Cinco partes (ver `BACKLOG.md`). | H1 | L | D-82, D-83, D-84, D-89, D-91 a D-98, RNF-DAT-01, RNF-DAT-03 |
| HT-05 | Auditoría: la tabla y los triggers del historial ya están en `db/` (la base rechaza escrituras sin usuario y nadie puede modificar `historial_cambios`). Falta el helper único de transacción interactiva en NestJS (`SET LOCAL ROLE` + `set_config`) y sus pruebas desde la API. | H1 | L | D-14, D-84, D-88, D-97, RNF-AUD-01 a RNF-AUD-05 |
| HT-06 | Eliminación lógica transversal en NestJS: filtro por defecto en consultas, restauración con motivo y traducción de los errores de la base (dependientes vigentes, padre eliminado, valor único ya vigente). Los índices únicos parciales y la liberación de la IP ya están en la base. | H1 | M | D-05, D-76, D-87, D-88, D-96, RNF-DAT-02, RNF-DAT-03 |
| HT-17 | Integridad del servicio: NestJS crea servicio y extensión en una transacción; los triggers de tipo, de extensión obligatoria y de reglas de `servicio_relacion` ya están en la base. Pruebas desde la API. | H1 | M | D-80, D-88, D-95, RNF-DAT-05 |
| HT-19 | Control de versión (concurrencia optimista) en la solicitud: NestJS compara la versión enviada con la actual; la base suma 1 en cada edición. | H1 | S | RF-GES-18, RNF-DAT-06, D-96 |
| HT-20 | Folio consecutivo por año: lo asigna la base (`siguiente_folio()` y su contador); NestJS solo comprueba con altas simultáneas que no se repite. | H1 | S | RF-SOL-13, D-96 |
| HT-23 | **Zona horaria de referencia America/Mazatlan:** configuración en contenedores y base de datos, y utilidades de fecha compartidas (mismo día, vencimientos) con pruebas en los límites del día. | H1 | S | D-90, RNF-OPE-08 |
| HT-08 | Semillas de catálogos con los valores de `10-fuentes-de-datos.md` (documento de consulta; ya cargados en `db/04_semilla.sql`), **sin** Estado operativo, Ambiente ni Migración de BD y con Tipo de componente sin "Base de Datos" ni "API / Microservicio". | H1 | S | D-35, D-86, D-87, D-89 |
| HT-15 | Semilla de datos ficticios para desarrollo y pruebas de pantallas (sin datos reales). | H1 | S | RNF-OPE-06 |
| HT-03 | Frontend SvelteKit: layout base, navegación por rol, Tailwind y componentes sin estilo propio (shadcn-svelte o bits-ui) y componentes de formulario. La tabla y el datalist se construyen en HU-16 y HU-06. | H2 | M | D-01, D-19, D-88, RNF-USA-01, RNF-USA-03 |
| HT-04 | Autenticación argon2id, sesión en servidor (cookie httpOnly y secure, tabla `sesion`, expiración a 60 minutos), bloqueo por intentos y guards por rol en NestJS. | H2 | L | D-16, D-17, D-88, RNF-SEG-01, RNF-SEG-04, RNF-SEG-07, RNF-SEG-09 |
| HT-18 | Primer administrador (semilla) y script de recuperación del acceso. | H2 | S | D-45, D-88, RNF-SEG-08 |
| HT-21 | Política de acceso a solicitudes en un solo lugar (guard y servicio): el programador, las suyas; el DBA, las asignadas en listados y escrituras; el administrador, todas; lectura por identificador para el departamento. Con pruebas de rechazo; la base repite las reglas con RLS (HT-27). | H2 | M | RNF-SEG-02, D-87, D-97 |
| HT-24 | **Seguridad web:** protección CSRF, cabeceras de seguridad, validación de toda entrada en el API (DTO con lista blanca), consultas parametrizadas (sin SQL armado a mano), escape de salida en la interfaz y límite de intentos en el inicio de sesión. | H2 | M | RNF-SEG-03 |
| HT-25 | **Errores, avisos y diálogos base:** formato único de errores del API con mensajes en español, cliente HTTP del web, y componentes de diálogo de confirmación, diálogo bloqueante con lista y aviso breve ("Cambios guardados"). | H2 | M | RNF-USA-01, RNF-USA-04, RF-INV-25, RF-SOL-09 |
| HT-09.1 | Logs estructurados y filtro global de excepciones en NestJS (el error inesperado se registra y el usuario ve un mensaje genérico). | H2 | S | RNF-OPE-05 |
| HT-07 | Búsqueda normalizada (sin mayúsculas, espacios ni acentos) para datalists: endpoint de sugerencias por letra y aviso de duplicados al terminar de escribir. Una sola función de normalización. | H3 | M | D-41, RNF-USA-05 |
| HT-11 | Catálogos genéricos: tabla de valores con estado, conteo de uso, renombrar, desactivar y eliminar solo si no está en uso; áreas ligadas a su dependencia (y desactivación en cascada). | H3 | M | D-71, D-82, D-90 |
| HT-10 | Consulta de "Servicios por vencer" sobre `fecha_vencimiento` (rangos de color y orden) y utilidades de fecha del calendario (primer mes bloqueado, mínimo mañana). Ya no hay regla de conteo (D-92); la regla de cancelación se construye con HU-47. | H8 | S | D-60, D-87, D-92, RF-VIG-02 |
| HT-12 | Importación: lectura de Excel con ExcelJS, plantillas por tipo, búsqueda de padres por nombre normalizado, validación por fila (formato, duplicados, valores fuera de catálogo), vista previa y creación en una sola transacción con historial "importación". | H9 | L | D-74, D-88 |
| HT-09.2 | Respaldo periódico de la base del sistema (con una restauración de prueba) y despliegue en el servidor interno. | H9 | M | D-21, RNF-OPE-03 |
| HT-26 | **Pruebas de rendimiento:** 30 usuarios concurrentes, consultas normales por debajo de 2 s, exportaciones de varios miles de registros y revisión de índices. | H9 | M | RNF-REN-01, RNF-REN-02, RNF-REN-03 |
| HT-27 | **Roles de base de datos y RLS en NestJS:** conexión con `app_api` y rol asumido por petición (lecturas incluidas); inicio de sesión con `rol_login`; consultas del programador siempre con `select` de las columnas permitidas; `sugerencias_texto()` para sus datalists; pruebas de rechazo por rol contra la base real. | H1 | M | D-97, RNF-SEG-02 |
| HT-28 | **Ejecutor de migraciones del esquema:** desde el primer despliegue a producción cada cambio es un archivo numerado en `db/migraciones/`; el ejecutor aplica en orden los que faltan y anota cada uno en una tabla de control. Antes del primer despliegue se edita `db/` y se recrea la base. | H9 | S | D-98, D-100 |
| HT-29 | **Revisión de tipos en la verificación:** se corrigen los errores de TypeScript que las pruebas (Vitest) no revisan y `pnpm verify` agrega el paso `typecheck` en API, paquete compartido y web; las imágenes de Docker se construyen y `docker compose up` levanta. | H1 | S | HT-22, HT-13, D-99 |
