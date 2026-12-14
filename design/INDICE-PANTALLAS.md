# Índice de pantallas por módulo

Los nombres de la columna **Pantalla** son los mismos que se ven en Claude Design (ejemplo: *4.2 Pendientes*). La columna **Archivo** es el nombre real del archivo, que **no se debe renombrar**: las pantallas se importan entre sí por ese nombre. Para buscar una pantalla, busca su nombre aquí y abre el archivo de la derecha.

Total: 201 pantallas. Las que tienen el mismo archivo base (por ejemplo `Inv-Listado`) son variantes de una misma pantalla.


## Módulo 0 · Acceso, estructura base y cuenta (11 pantallas)


### Módulo 0 · Acceso

| Pantalla | Archivo |
|---|---|
| 0.1 Inicio de sesión · Normal | `project/Main.dc.html` |
| 0.1 Inicio de sesión · Error de credenciales | `project/Login-Error.dc.html` |
| 0.1 Inicio de sesión · Cuenta bloqueada | `project/Login-Bloqueada.dc.html` |

### Módulo 0 · Estructura base por rol

| Pantalla | Archivo |
|---|---|
| 0.2 Estructura base · Administrador | `project/Base-Admin.dc.html` |
| 0.2 Estructura base · DBA | `project/Base-DBA.dc.html` |
| 0.2 Estructura base · Programador | `project/Base-Programador.dc.html` |

### Módulo 0 · Acceso denegado y registro no encontrado

| Pantalla | Archivo |
|---|---|
| 0.3 Registro no encontrado | `project/Registro-No-Encontrado.dc.html` |
| 0.3 Acceso denegado | `project/Acceso-Denegado.dc.html` |

### Módulo 0 · Mi cuenta

| Pantalla | Archivo |
|---|---|
| 0.4 Mi cuenta · Normal | `project/Cuenta-Normal.dc.html` |
| 0.4 Mi cuenta · Error | `project/Cuenta-Error.dc.html` |
| 0.4 Mi cuenta · Guardado | `project/Cuenta-Guardado.dc.html` |

## Módulo 1 · Inicio (3 pantallas)


### Módulo 1 · Inicio

| Pantalla | Archivo |
|---|---|
| 1.1 Inicio · DBA | `project/Inicio-DBA.dc.html` |
| 1.2 Inicio · Administrador | `project/Inicio-Admin.dc.html` |
| 1.2 Inicio · Administrador sin pendientes | `project/Inicio-Admin-Sin-Pendientes.dc.html` |

## Módulo 2 · IP (23 pantallas)


### Módulo 2 · 2.1 Listado de IP

| Pantalla | Archivo |
|---|---|
| 2.1 Normal | `project/Listado-IP.dc.html` |
| 2.1 Con filtros | `project/Listado-IP-Filtros.dc.html` |
| 2.1 Sin resultados | `project/Listado-IP-SinResultados.dc.html` |
| 2.1 Sin registros | `project/Listado-IP-Vacio.dc.html` |
| 2.1 Mostrando eliminados | `project/Listado-IP-Eliminados.dc.html` |
| 2.1 50 por página, con desplazamiento | `project/Listado-IP-50.dc.html` |
| 2.1 Con campos pendientes | `project/Listado-IP-Pendientes.dc.html` |

### Módulo 2 · 2.2 Detalle de IP

| Pantalla | Archivo |
|---|---|
| 2.2 Datos | `project/Detalle-IP.dc.html` |
| 2.2 Relaciones | `project/Detalle-IP-Relaciones.dc.html` |
| 2.2 Historial de cambios | `project/Detalle-IP-Historial.dc.html` |
| 2.2 Inactiva, creada para una solicitud | `project/Detalle-IP-Inactiva.dc.html` |
| 2.2 Eliminada | `project/Detalle-IP-Eliminado.dc.html` |
| 2.2 Activa, sin solicitud | `project/Detalle-IP-Sin-Solicitud.dc.html` |

### Módulo 2 · 2.3 Alta y edición de IP

| Pantalla | Archivo |
|---|---|
| 2.3 Vacío | `project/Form-IP.dc.html` |
| 2.3 Con errores | `project/Form-IP-Errores.dc.html` |
| 2.3 Formato inválido | `project/Form-IP-Invalido.dc.html` |
| 2.3 Edición | `project/Form-IP-Edicion.dc.html` |
| 2.3 Sugerencias de VLAN | `project/Form-IP-Sugerencias.dc.html` |
| 2.3 Creada para una solicitud | `project/Form-IP-Con-Solicitud.dc.html` |
| 2.3 Sin solicitud | `project/Form-IP-Sin-Solicitud.dc.html` |

### Módulo 2 · 2.4 Diálogos de IP

| Pantalla | Archivo |
|---|---|
| 2.4 Eliminar | `project/Dialogo-IP-Eliminar.dc.html` |
| 2.4 No se puede eliminar | `project/Dialogo-IP-Bloqueado.dc.html` |
| 2.4 Restaurar | `project/Dialogo-IP-Restaurar.dc.html` |

## Módulo 3 · Solicitudes del programador (28 pantallas)


### Módulo 3 · 3.1 Mis solicitudes (programador)

| Pantalla | Archivo |
|---|---|
| 3.1 Vigentes | `project/Mis-Solicitudes.dc.html` |
| 3.1 Finalizadas y canceladas | `project/Mis-Solicitudes-Cerradas.dc.html` |
| 3.1 Sin solicitudes | `project/Mis-Solicitudes-Vacio.dc.html` |

### Módulo 3 · 3.2 Nueva solicitud · Paso 1

| Pantalla | Archivo |
|---|---|
| 3.2 Base | `project/Solicitud-Paso1.dc.html` |
| 3.2 Lista de proyectos | `project/Solicitud-Paso1-Lista.dc.html` |
| 3.2 Proyecto existente | `project/Solicitud-Paso1-Existente.dc.html` |
| 3.2 Proyecto nuevo | `project/Solicitud-Paso1-Nuevo.dc.html` |
| 3.2 Nombre parecido | `project/Solicitud-Paso1-Parecido.dc.html` |
| 3.2 Con errores | `project/Solicitud-Paso1-Errores.dc.html` |

### Módulo 3 · 3.3 Nueva solicitud · Paso 2

| Pantalla | Archivo |
|---|---|
| 3.3 Con tres elementos | `project/Solicitud-Paso2.dc.html` |
| 3.3 Sin elementos | `project/Solicitud-Paso2-Vacio.dc.html` |
| 3.3 Con error | `project/Solicitud-Paso2-Error.dc.html` |
| 3.3 Solicitud de base de datos | `project/Solicitud-Paso2-BaseDatos.dc.html` |
| 3.3 Confirmar configuración de base de datos | `project/Dialogo-BD-Configuracion.dc.html` |
| 3.3 Solicitud de API | `project/Solicitud-Paso2-API.dc.html` |
| 3.3 Solicitud de servidor virtual | `project/Solicitud-Paso2-VM.dc.html` |

### Módulo 3 · 3.4 Nueva solicitud · Paso 3 y envío

| Pantalla | Archivo |
|---|---|
| 3.4 Revisión | `project/Solicitud-Paso3.dc.html` |
| 3.4 Confirmar envío | `project/Dialogo-Enviar-Solicitud.dc.html` |
| 3.4 Solicitud enviada | `project/Solicitud-Enviada.dc.html` |
| 3.4 Revisión con base de datos | `project/Solicitud-Paso3-BaseDatos.dc.html` |

### Módulo 3 · 3.5 Detalle de mi solicitud

| Pantalla | Archivo |
|---|---|
| 3.5 Solicitado | `project/Solicitud-Detalle.dc.html` |
| 3.5 En curso | `project/Solicitud-Detalle-EnCurso.dc.html` |
| 3.5 Pendiente | `project/Solicitud-Detalle-Pendiente.dc.html` |
| 3.5 Finalizado | `project/Solicitud-Detalle-Finalizado.dc.html` |

### Módulo 3 · 3.6 Editar y cancelar mi solicitud

| Pantalla | Archivo |
|---|---|
| 3.6 Editar · Paso 1 | `project/Solicitud-Paso1-Edicion.dc.html` |
| 3.6 Editar · Último paso | `project/Solicitud-Paso3-Edicion.dc.html` |
| 3.6 Diálogo de cancelación | `project/Dialogo-Cancelar-Solicitud.dc.html` |
| 3.6 Ya no se puede editar | `project/Solicitud-Detalle-Asignado.dc.html` |

## Módulo 4 · Gestión de solicitudes (31 pantallas)


### Módulo 4 · 4.1 Listado del administrador

| Pantalla | Archivo |
|---|---|
| 4.1 Todas las solicitudes | `project/Gestion-Listado.dc.html` |
| 4.1 Sin asignar | `project/Gestion-Listado-Sin-Asignar.dc.html` |
| 4.1 Filtros activos | `project/Gestion-Listado-Filtros.dc.html` |
| 4.1 Sin resultados | `project/Gestion-Listado-Sin-Resultados.dc.html` |
| 4.1 Sin asignar, vacío | `project/Gestion-Listado-Sin-Asignar-Vacio.dc.html` |

### Módulo 4 · 4.2 Listados del DBA

| Pantalla | Archivo |
|---|---|
| 4.2 Asignadas a mí | `project/Gestion-Listado-Asignadas.dc.html` |
| 4.2 En curso | `project/Gestion-Listado-En-Curso.dc.html` |
| 4.2 Pendientes | `project/Gestion-Listado-Pendientes.dc.html` |

### Módulo 4 · 4.3 Archivo

| Pantalla | Archivo |
|---|---|
| 4.3 Archivo (administrador) | `project/Gestion-Listado-Archivo.dc.html` |
| 4.3 Archivo (DBA) | `project/Gestion-Listado-Archivo-DBA.dc.html` |

### Módulo 4 · 4.4 Detalle de la solicitud

| Pantalla | Archivo |
|---|---|
| 4.4 Solicitado (administrador) | `project/Gestion-Detalle-Solicitado.dc.html` |
| 4.4 Asignado (administrador) | `project/Gestion-Detalle-Asignado-Admin.dc.html` |
| 4.4 Asignado (DBA) | `project/Gestion-Detalle-Asignado.dc.html` |
| 4.4 En curso, faltan elementos | `project/Gestion-Detalle.dc.html` |
| 4.4 En curso, todo creado | `project/Gestion-Detalle-En-Curso-Listo.dc.html` |
| 4.4 Pendiente | `project/Gestion-Detalle-Pendiente.dc.html` |
| 4.4 Finalizado, con reabrir | `project/Gestion-Detalle-Finalizado.dc.html` |
| 4.4 Cancelado | `project/Gestion-Detalle-Cancelado.dc.html` |

### Módulo 4 · 4.5 Asignar y reasignar

| Pantalla | Archivo |
|---|---|
| 4.5 Asignar solicitud | `project/Gestion-Dialogo-Asignar.dc.html` |
| 4.5 Reasignar solicitud | `project/Gestion-Dialogo-Reasignar.dc.html` |
| 4.5 Confirmación al asignar | `project/Gestion-Dialogo-Asignada.dc.html` |

### Módulo 4 · 4.6 Dejar pendiente, iniciar, retomar y cancelar

| Pantalla | Archivo |
|---|---|
| 4.6 Dejar pendiente | `project/Gestion-Dialogo-Pendiente.dc.html` |
| 4.6 Dejar pendiente, con error | `project/Gestion-Dialogo-Pendiente-Error.dc.html` |
| 4.6 Iniciar solicitud | `project/Gestion-Dialogo-Iniciar.dc.html` |
| 4.6 Retomar solicitud | `project/Gestion-Dialogo-Retomar.dc.html` |
| 4.6 Cancelar solicitud | `project/Gestion-Dialogo-Cancelar.dc.html` |

### Módulo 4 · 4.7 Reabrir, elementos faltantes y finalizar

| Pantalla | Archivo |
|---|---|
| 4.7 Reabrir solicitud | `project/Gestion-Dialogo-Reabrir.dc.html` |
| 4.7 Faltan elementos para finalizar | `project/Gestion-Dialogo-Faltan-Elementos.dc.html` |
| 4.7 Finalizar solicitud | `project/Gestion-Dialogo-Finalizar.dc.html` |

### Módulo 4 · 4.8 Comentarios internos e historial

| Pantalla | Archivo |
|---|---|
| 4.8 Comentarios internos | `project/Gestion-Detalle-Comentarios.dc.html` |
| 4.8 Historial | `project/Gestion-Detalle-Historial.dc.html` |

## Módulo 5 · Inventario (65 pantallas)


### Módulo 5 · 5.1 Proyectos

| Pantalla | Archivo |
|---|---|
| 5.1 Listado de proyectos | `project/Inv-Listado.dc.html` |
| 5.1 Detalle · Datos | `project/Inv-Detalle.dc.html` |
| 5.1 Detalle · Servicios | `project/Inv-Detalle-Proyecto-Servicios.dc.html` |
| 5.1 Detalle · Solicitudes | `project/Inv-Detalle-Proyecto-Solicitudes.dc.html` |
| 5.1 Detalle · Historial de cambios | `project/Inv-Detalle-Proyecto-Historial.dc.html` |
| 5.1 Nuevo proyecto | `project/Inv-Form.dc.html` |
| 5.1 Escribiendo: sugerencias | `project/Inv-Form-Proyectosugerencias.dc.html` |
| 5.1 Al terminar de escribir: nombre parecido | `project/Inv-Form-Proyectoparecido.dc.html` |

### Módulo 5 · 5.2 Listados de aplicaciones, APIs y bases de datos

| Pantalla | Archivo |
|---|---|
| 5.2 Aplicaciones | `project/Inv-Listado-Aplicaciones.dc.html` |
| 5.2 APIs | `project/Inv-Listado-Apis.dc.html` |
| 5.2 Bases de datos | `project/Inv-Listado-Bd.dc.html` |

### Módulo 5 · 5.3 Detalle de servicios

| Pantalla | Archivo |
|---|---|
| 5.3 Aplicación · Datos | `project/Inv-Detalle-Aplicacion.dc.html` |
| 5.3 Aplicación · Relaciones | `project/Inv-Detalle-Aplicacion-Relaciones.dc.html` |
| 5.3 Aplicación · Historial | `project/Inv-Detalle-Aplicacion-Historial.dc.html` |
| 5.3 Base de datos · Datos | `project/Inv-Detalle-Bd.dc.html` |
| 5.3 Base de datos · Relaciones | `project/Inv-Detalle-Bd-Relaciones.dc.html` |

### Módulo 5 · 5.4 Formularios de servicios

| Pantalla | Archivo |
|---|---|
| 5.4 Nueva aplicación | `project/Inv-Form-Aplicacion.dc.html` |
| 5.4 Nueva base de datos | `project/Inv-Form-Bd.dc.html` |

### Módulo 5 · 5.5 Servidores virtuales

| Pantalla | Archivo |
|---|---|
| 5.5 Listado | `project/Inv-Listado-Vm.dc.html` |
| 5.5 Detalle · Datos | `project/Inv-Detalle-Vm.dc.html` |
| 5.5 Detalle · Relaciones | `project/Inv-Detalle-Vm-Relaciones.dc.html` |
| 5.5 Nuevo servidor virtual | `project/Inv-Form-Vm.dc.html` |

### Módulo 5 · 5.6 Hosts físicos

| Pantalla | Archivo |
|---|---|
| 5.6 Listado | `project/Inv-Listado-Hosts.dc.html` |
| 5.6 Detalle · Datos | `project/Inv-Detalle-Host.dc.html` |
| 5.6 Detalle · Relaciones | `project/Inv-Detalle-Host-Relaciones.dc.html` |
| 5.6 Nuevo host físico | `project/Inv-Form-Host.dc.html` |

### Módulo 5 · 5.7 Redes y VLANs

| Pantalla | Archivo |
|---|---|
| 5.7 Listado de redes | `project/Inv-Listado-Redes.dc.html` |
| 5.7 Red · Datos | `project/Inv-Detalle-Red.dc.html` |
| 5.7 Red · Relaciones | `project/Inv-Detalle-Red-Relaciones.dc.html` |
| 5.7 Listado de VLANs | `project/Inv-Listado-Vlans.dc.html` |
| 5.7 VLAN · Datos | `project/Inv-Detalle-Vlan.dc.html` |
| 5.7 VLAN · Relaciones | `project/Inv-Detalle-Vlan-Relaciones.dc.html` |
| 5.7 Nueva red | `project/Inv-Form-Red.dc.html` |
| 5.7 Nueva VLAN | `project/Inv-Form-Vlan.dc.html` |

### Módulo 5 · 5.8 API: detalle y alta

| Pantalla | Archivo |
|---|---|
| 5.8 API · Datos | `project/Inv-Detalle-Api.dc.html` |
| 5.8 API · Relaciones | `project/Inv-Detalle-Api-Relaciones.dc.html` |
| 5.8 API · Historial de cambios | `project/Inv-Detalle-Api-Historial.dc.html` |
| 5.8 Nueva API | `project/Inv-Form-Api.dc.html` |
| 5.8 Nueva API, con errores | `project/Inv-Form-Api-Errores.dc.html` |
| 5.8 Editar API | `project/Inv-Form-Api-Editar.dc.html` |

### Módulo 5 · 5.9 Editar registros del inventario

| Pantalla | Archivo |
|---|---|
| 5.9 Editar proyecto | `project/Inv-Form-Proyecto-Editar.dc.html` |
| 5.9 Editar aplicación | `project/Inv-Form-Aplicacion-Editar.dc.html` |
| 5.9 Editar base de datos | `project/Inv-Form-Bd-Editar.dc.html` |
| 5.9 Editar servidor virtual | `project/Inv-Form-Vm-Editar.dc.html` |
| 5.9 Editar host físico | `project/Inv-Form-Host-Editar.dc.html` |
| 5.9 Editar red | `project/Inv-Form-Red-Editar.dc.html` |
| 5.9 Editar VLAN | `project/Inv-Form-Vlan-Editar.dc.html` |
| 5.9 Cambios guardados | `project/Inv-Aviso-Guardado.dc.html` |
| 5.9 Registro creado | `project/Inv-Aviso-Creada.dc.html` |

### Módulo 5 · 5.10 Activar e inactivar

| Pantalla | Archivo |
|---|---|
| 5.10 API inactiva | `project/Inv-Detalle-Api-Inactivo.dc.html` |
| 5.10 Marcar como inactivo | `project/Inv-Dialogo-Inactivar.dc.html` |
| 5.10 Marcar como activo | `project/Inv-Dialogo-Activar.dc.html` |

### Módulo 5 · 5.11 Eliminar y restaurar

| Pantalla | Archivo |
|---|---|
| 5.11 Eliminar aplicación | `project/Inv-Dialogo-Eliminar-Aplicacion.dc.html` |
| 5.11 Eliminar API | `project/Inv-Dialogo-Eliminar-Api.dc.html` |
| 5.11 Eliminar base de datos | `project/Inv-Dialogo-Eliminar-Bd.dc.html` |
| 5.11 Registro eliminado | `project/Inv-Aviso-Eliminado.dc.html` |
| 5.11 Proyecto con servicios | `project/Inv-Dialogo-Bloqueado-Proyecto.dc.html` |
| 5.11 Servidor virtual con servicios | `project/Inv-Dialogo-Bloqueado-Vm.dc.html` |
| 5.11 Host con servidores virtuales | `project/Inv-Dialogo-Bloqueado-Host.dc.html` |
| 5.11 Red con VLANs | `project/Inv-Dialogo-Bloqueado-Red.dc.html` |
| 5.11 VLAN con IP | `project/Inv-Dialogo-Bloqueado-Vlan.dc.html` |
| 5.11 Registro eliminado (administrador) | `project/Inv-Detalle-Aplicacion-Eliminado.dc.html` |
| 5.11 Restaurar registro | `project/Inv-Dialogo-Restaurar.dc.html` |
| 5.11 Restaurar, proyecto eliminado | `project/Inv-Dialogo-Restaurar-Bloqueado.dc.html` |
| 5.11 Registro restaurado | `project/Inv-Aviso-Restaurado.dc.html` |

## Módulo 6 · Administración (catálogos, dependencias y áreas, usuarios) (27 pantallas)


### Módulo 6 · 6.1 Catálogos: listas de valores

| Pantalla | Archivo |
|---|---|
| 6.1 Catálogos · Sistema operativo | `project/Cat-Catalogos.dc.html` |
| 6.1 Vista del DBA | `project/Cat-Catalogos-So-Dba.dc.html` |
| 6.1 Criticidad | `project/Cat-Catalogos-Criticidad.dc.html` |
| 6.1 Estilo de la API | `project/Cat-Catalogos-Estilo-Api.dc.html` |
| 6.1 Agregar valor | `project/Cat-Dialogo-Agregar.dc.html` |
| 6.1 Agregar valor, con sugerencias | `project/Cat-Dialogo-Agregar-Sugerencias.dc.html` |
| 6.1 Agregar valor, ya existe | `project/Cat-Dialogo-Agregar-Error.dc.html` |
| 6.1 Renombrar valor | `project/Cat-Dialogo-Renombrar.dc.html` |
| 6.1 Desactivar valor en uso | `project/Cat-Dialogo-Desactivar.dc.html` |
| 6.1 Activar valor | `project/Cat-Dialogo-Activar.dc.html` |
| 6.1 Valor agregado | `project/Cat-Dialogo-Agregado.dc.html` |

### Módulo 6 · 6.2 Dependencias y áreas

| Pantalla | Archivo |
|---|---|
| 6.2 Dependencias | `project/Cat-Catalogos-Dependencias.dc.html` |
| 6.2 Áreas | `project/Cat-Catalogos-Areas.dc.html` |
| 6.2 Agregar área | `project/Cat-Dialogo-Agregar-Area.dc.html` |
| 6.2 Desactivar dependencia con áreas | `project/Cat-Dialogo-Desactivar-Dependencia.dc.html` |

### Módulo 6 · 6.3 Usuarios

| Pantalla | Archivo |
|---|---|
| 6.3 Listado de usuarios | `project/Usr-Listado.dc.html` |
| 6.3 Listado con filtros | `project/Usr-Listado-Filtros.dc.html` |
| 6.3 Sin resultados | `project/Usr-Listado-Sinresultados.dc.html` |
| 6.3 Nuevo usuario | `project/Usr-Form.dc.html` |
| 6.3 Nuevo usuario, con errores | `project/Usr-Form-Nuevo-Error.dc.html` |
| 6.3 Editar usuario | `project/Usr-Form-Editar.dc.html` |
| 6.3 Restablecer contraseña | `project/Usr-Dialogo-Restablecer.dc.html` |
| 6.3 Restablecer, con error | `project/Usr-Dialogo-Restablecer-Error.dc.html` |
| 6.3 Contraseña restablecida | `project/Usr-Dialogo-Restablecida.dc.html` |
| 6.3 Desactivar usuario | `project/Usr-Dialogo-Desactivar.dc.html` |
| 6.3 Desactivar, con solicitudes vigentes | `project/Usr-Dialogo-Desactivar-Advertencia.dc.html` |
| 6.3 Activar usuario | `project/Usr-Dialogo-Activar.dc.html` |

## Módulo 7 · Panel, exportación e importación (13 pantallas)


### Módulo 7 · 7.1 Panel de indicadores

| Pantalla | Archivo |
|---|---|
| 7.1 Panel · Administrador | `project/Ind-Panel.dc.html` |
| 7.1 Panel · DBA | `project/Ind-Panel-Dba.dc.html` |

### Módulo 7 · 7.2 Exportación

| Pantalla | Archivo |
|---|---|
| 7.2 Exportar a Excel | `project/Exp-Dialogo-Excel.dc.html` |
| 7.2 Exportar a PDF | `project/Exp-Dialogo-Pdf.dc.html` |
| 7.2 Archivo generado | `project/Exp-Dialogo-Generado.dc.html` |
| 7.2 Nada que exportar | `project/Exp-Dialogo-Vacio.dc.html` |

### Módulo 7 · 7.3 Importar

| Pantalla | Archivo |
|---|---|
| 7.3 Importar · Paso 1 · Subir archivo | `project/Imp-Importacion.dc.html` |
| 7.3 Importar · Paso 1 · Archivo elegido | `project/Imp-Importacion-Paso1archivo.dc.html` |
| 7.3 Importar · Paso 2 · Revisar | `project/Imp-Importacion-Paso2.dc.html` |
| 7.3 Importar · Paso 3 · Confirmar | `project/Imp-Importacion-Paso3.dc.html` |
| 7.3 Importación terminada | `project/Imp-Importacion-Terminada.dc.html` |
| 7.3 Importar APIs · Archivo elegido | `project/Imp-Importacion-Paso1apis.dc.html` |
| 7.3 Importar · Vista del DBA | `project/Imp-Importacion-Paso1dba.dc.html` |
