# Diseños de pantallas

Aquí van los diseños creados en Claude Design (módulos 0 a 7). Son la **referencia visual** de cada pantalla: distribución, componentes, textos y estados. No son la fuente de la lógica.

## Dónde están
Las pantallas exportadas de Claude Design están en `design/` (raíz del repositorio): `design/project/` tiene las 201 pantallas, `design/INDICE-PANTALLAS.md` las lista por módulo y `design/LEEME.md` explica cómo leerlas. No se renombran sus archivos porque se importan entre sí. Este README conserva las reglas para quien implementa y la lista de lo que las decisiones cambiaron.

## Mapa módulo → historias
La carpeta de cada módulo es `design/project/` (todas juntas); el archivo de cada pantalla está en `design/INDICE-PANTALLAS.md`.

| Módulo | Carpeta | Historias | Hito |
|---|---|---|---|
| 0 · Acceso (incluye 0.3 "Acceso denegado") y Mi cuenta | | HU-01 a HU-04 | H2 |
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 · Gestión de solicitudes | | HU-26 a HU-34, HU-42, HU-47, HU-53, HU-54 | H7 |
| 5 · Inventario (incluye 5.8 API) | | HU-07 a HU-19, HU-44, HU-45, HU-49, HU-50 | H4 y H5 |
| 6 | | | |
| 7 | | | |

## Reglas para quien implementa
1. **El diseño manda en lo visual; las historias, `12-atributos.md`, `reglas-de-negocio.md` y `db/` mandan en todo lo demás** (campos, permisos, estados, validaciones).
2. Los diseños son anteriores a varias decisiones. Si una pantalla muestra algo de esta lista, **no se implementa tal cual**; manda `decisiones.md`:
   - Número en la VLAN: la VLAN se identifica solo por su nombre (D-81).
   - Tarjeta "En producción" en el panel: quedan tres tarjetas (D-73, D-87).
   - Pestaña "Comentarios internos": ya no existe; hay un campo Notas (D-87).
   - Tiempo de actividad "Temporal" con meses o conteo desde la finalización: ahora es una fecha de vencimiento elegida en un calendario (D-92).
   - Usuario "Sistema" en el historial: lo firma quien ejecuta la acción (D-93).
   - Solicitar VM o IP: la solicitud pide solo proyecto y servicios (D-87).
   - Restaurar solo para el administrador: restauran todos los usuarios del departamento, con motivo (D-87).
   - Inicio de sesión · Cuenta bloqueada (`Login-Bloqueada`): no se usa. El login responde siempre el mismo mensaje, sin distinguir cuenta bloqueada, inexistente ni contraseña mala (HU-01, HT-04.2), para no revelar qué cuentas existen; se muestra la variante de error de credenciales.
   - Usuarios (6.3, HU-03): el formulario decía del usuario «Después no se puede cambiar»; ahora lo cambia cada persona desde Mi cuenta (D-82), y la pantalla lo dice. La pantalla «Contraseña restablecida» (`Usr-Dialogo-Restablecida`) es un aviso verde «Contraseña restablecida» y no un diálogo. El listado no pagina por ahora (HU-16 trae la tabla genérica, D-106). Al desactivar o quitar el rol a otro administrador se pide su contraseña, y nadie desactiva su cuenta ni cambia su rol (D-106).
   - Campo con sugerencias (HU-06, D-112): las sugerencias son un combobox propio y no el `<datalist>` nativo. El aviso «Ya existe un proyecto parecido» se hace con «Ver el existente» como botón que selecciona (el enlace llega con las pantallas de detalle de H4 y H5). La variante de la solicitud («¿Quisiste decir…?», «Usar el existente» y «Crear uno nuevo») es de HU-22.
   - Listados de infraestructura (HU-16.2, D-116): sin la columna «Ambiente» (D-86); el estado se escribe como texto hasta HU-18; los encabezados ordenan al hacer clic aunque el diseño no los dibuja; la búsqueda se aplica mientras se escribe; «Nuevo…» y «Con campos pendientes» llegan con HU-18 y HU-07 a HU-10.
   - Filtros de los listados (HU-16.3, D-117): listas desplegables con «todas», casilla «Mostrar eliminados», recuadros de filtros activos y «Quitar filtros»; Forti se agrega a Redes y VLANs aunque el diseño no lo dibuja; «Activo» e «Inactivo» son el Estado de registro y Eliminado es la casilla; la criticidad y demás valores de catálogo van como texto sencillo, sin recuadro, cuando lleguen Aplicaciones, APIs y Bases de datos.
   - Detalle de infraestructura (HU-17, D-118): sin «Tiempo de actividad» ni «Temporal · N meses» (D-92: solo «Vence el» o «Indefinido»); sin «¿Creada para una solicitud?» (D-87); el aviso del registro eliminado no dice quién puede restaurarlo (cualquier usuario del departamento, con motivo, D-87); los botones Editar, Inactivar o Activar, Eliminar y Restaurar están desactivados hasta H5; el historial queda para HU-19; los servicios alojados en un servidor virtual llegan con H5.
   - Estado y campos pendientes (HU-18, D-119): círculo lleno, hueco o ninguno según el estado, con el texto siempre escrito; las celdas vacías dicen «No aplica» (el diseño mezcla «No aplica» y «(sin asignar)»); el aviso de campos pendientes del listado es un icono junto al nombre y el del detalle lista lo que falta; «Con campos pendientes» es una casilla como «Mostrar eliminados»; «Restaurar» en las filas eliminadas ya está (HU-15).
   - Eliminar y restaurar (HU-15, D-132; `Inv-Dialogo-Eliminar-*`, `Inv-Dialogo-Bloqueado-*`, `Inv-Dialogo-Restaurar*`): los textos no dicen que solo el administrador restaura (D-87), el diálogo de restaurar pide el motivo y no promete recuperar la IP de un host o un servidor virtual.
   - Nueva solicitud, paso 2 (HU-21.2, D-135; `Solicitud-Paso2*`): sin «Agregar servidor virtual» ni «Agregar IP» (D-87), fecha de vencimiento o «Indefinido» en lugar de la duración en meses (D-92), y la base de datos agrega «Puerto».
   - Nueva solicitud, paso 3 y «Solicitud enviada» (HU-21.3, D-136): se edita o cancela mientras no esté finalizada (D-87), y «Ver mi solicitud» llega con el detalle (HU-23).
   - Detalle de mi solicitud (HU-23, HU-40, D-138; `Solicitud-Detalle*`): columna «Estado» de cada servicio, sin el aviso «comunícate con el departamento» (D-87); «Editar» y «Cancelar solicitud» llegan con HU-24 y HU-25.
   - Editar mi solicitud (HU-24, D-139; variantes `edicion` de `Solicitud-Paso1` y `Solicitud-Paso3`): los mismos tres pasos; las tarjetas ya creadas se muestran sin poder cambiarse ni quitarse.
   - Cancelar mi solicitud (HU-25, D-140; `Dialogo-Cancelar-Solicitud`): lo ya creado «quedará marcado para revisión» (D-68), y el motivo es obligatorio desde Asignado.
   - Bandeja del administrador (HU-26, D-141; `Gestion-Listado*`): sin «Exportar» (HU-38) y «Asignar» y «Reasignar» en la columna Acciones de la bandeja (HU-27, D-142).
   - Detalle del departamento (HU-54, D-143; `Gestion-Detalle*`): sin hilo de comentarios (campo Notas), «Vencimiento» en lugar de «Tiempo de actividad», sin VM en los elementos, y las acciones que aún no existen no se muestran.
   - Alta de red y VLAN (HU-07, D-121; `Inv-Form-Red` e `Inv-Form-Vlan`): el diseño es anterior a D-83 y no trae el forti, el segmento (CIDR) ni la puerta de enlace; el formulario los agrega, con el forti como campo con sugerencias que agrega el valor a Catálogos si no existe y un aviso ámbar si el de la VLAN no es el de su red. «¿Está activa?» y Notas van como campos comunes; sin «Tiempo de actividad» (D-92).
   - Alta de IP (HU-08, D-122; `Form-IP` y sus variantes): sin «Tiempo de actividad» ni «Duración (meses)» (D-92), sin «¿Fue creada para cumplir con una solicitud?», «Solicitud» ni «Motivo de creación» (D-87), y sin «Asignada a»: la IP se liga a un equipo desde el host físico o el servidor virtual (D-30). La pregunta «¿Está activa?» queda con su texto de IP; la dirección repetida es un mensaje bajo el campo, sin «Ver la IP existente»; se agrega el aviso ámbar de dirección fuera del segmento de la VLAN.
   - Alta de host físico (HU-09, D-123; `Inv-Form-Host`): sin «Tiempo de actividad» (D-85), sin «¿Fue creado para cumplir con una solicitud?», «Solicitud» ni «Motivo de creación» (D-87); se agregan «Ubicación» (D-83) y las Notas. La IP se busca entre las libres de tipo host físico y no muestra el aviso de «ya existe una parecida».
   - Alta de servidor virtual (HU-10, D-124; `Inv-Form-Vm`): sin «Ambiente» (D-86), sin «Tiempo de actividad» ni «Duración (meses)» (D-92) y sin «¿Fue creado para cumplir con una solicitud?», «Solicitud» ni «Motivo de creación» (D-87); se agregan las Notas y las dos banderas pasan a casillas. La IP se busca entre las libres de tipo servidor virtual y no muestra el aviso de «ya existe una parecida»; Docker y Compose traen sus versiones usuales escritas.
   - Alta de proyecto (HU-11, D-125; `Inv-Form` con `PROY` y sus variantes): sin «¿Fue creado para cumplir con una solicitud?», «Solicitud» ni «Motivo de creación» (D-87) y sin «Tiempo de actividad» ni «Duración (meses)» (D-92); se agregan las Notas. La dependencia y el área se eligen o se escriben, y el área se busca dentro de la dependencia elegida. El listado muestra Servicios y Solicitudes como conteos.
   - Alta de base de datos (HU-13, D-127; `Inv-Form-Bd` y sus variantes): sin «Estado operativo» ni «Ambiente» (D-86), sin «¿Fue creado para cumplir con una solicitud?», «Solicitud» ni «Motivo de creación» (D-87) y sin «Tiempo de actividad» ni «Duración (meses)» (D-92). Los cinco datos del respaldo que el diseño trae sueltos (estado, nombre, ubicación, ruta y usuario) se separan: el estado y el usuario son de la base, y el nombre, la ubicación, la ruta, la frecuencia y las notas forman el bloque repetible de respaldos (D-82, D-83). Se agregan las Notas y «¿Está activa?». El listado no trae «Estado operativo».
   - Relaciones del alta de aplicación y de API (HU-14, D-128; `Inv-Form-Aplicacion`, `Inv-Form-Api`): los campos «Consume» y «Consulta» del diseño pasan a ser dos listas para elegir (no se crea nada ahí), cada elegido es una etiqueta que se quita y se muestra con su proyecto («Nombre · Proyecto»). La base de datos no las lleva (D-80).
   - Alta de aplicación y de API (HU-12, D-126; `Inv-Form-Aplicacion`, `Inv-Form-Api` y sus variantes): sin «Estado operativo» ni «Ambiente» (D-86), sin «¿Fue creado para cumplir con una solicitud?», «Solicitud» ni «Motivo de creación» (D-87) y sin «Tiempo de actividad» ni «Duración (meses)» (D-92); se agregan las Notas y «¿Está activa?». La criticidad, el despliegue, el tipo de componente, la arquitectura y el estilo se eligen o se escriben (HU-06). Los listados no traen «Estado operativo».
   - Catálogos (6.1 y 6.2, HU-05, D-113): las variantes «Vista del DBA», Criticidad y Estilo de la API son la misma pantalla con otra lista abierta; las acciones son las mismas para el DBA y el administrador. «Valor agregado» es un aviso verde, no un diálogo. El diálogo «Agregar valor, ya existe» muestra el error de la API bajo el campo. Dependencias y áreas (HU-48, D-114): «Ver áreas» y el filtro «Dependencia: todas» son el mismo parámetro de la dirección; «Agregar área» pide la dependencia elegida de la lista; «En uso» de una dependencia no cuenta sus áreas.
3. Si un diseño contradice un documento y no está en la lista, preguntar antes de cambiar nada, y actualizar el documento si cambia una decisión.
4. Textos de la interfaz en español. Solo navegadores de escritorio (D-63).
