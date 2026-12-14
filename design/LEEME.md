# Pantallas del Inventario DBA (exportadas de Claude Design)

Contenido de esta carpeta:

- `project/`: las 201 pantallas (`.dc.html`), el lienzo (`canvas.json`) y el logo (`logo-sfa.png`). Son copias **idénticas** a las de Claude Design; no se modificó ningún archivo.
- `INDICE-PANTALLAS.md`: lista de pantallas por módulo, con el nombre que tienen en Claude Design (por ejemplo, *4.2 Pendientes*) y el archivo que le corresponde.
- `indice-pantallas.json`: lo mismo que el índice, en formato para programas.

## Reglas

1. **No cambiar los nombres de los archivos de `project/`.** Las pantallas se importan entre sí por su nombre (por ejemplo, `Inv-Listado-Vm.dc.html` carga `Inv-Listado` con la variante `vm`). Por eso la carpeta no se divide por módulos: el módulo y el nombre de cada pantalla se consultan en el índice.
2. **Son referencia de diseño, no código final.** Los archivos usan el entorno de Claude Design (`x-dc`, `dc-import`, `sc-for`) y no se abren solos en el navegador. Sirven para leer el marcado, los colores (verdes de la Secretaría, tipografía IBM Plex Sans), tamaños y textos, y reconstruir cada pantalla en SvelteKit. Para verlas funcionando, se usa el diseño en Claude Design.
3. **Si el diseño y los documentos se contradicen, mandan los documentos** (`12-atributos.md` y `decisiones.md`). Estas pantallas están atrás de ellos en lo siguiente:
   - Todavía muestran **Estado operativo** y **Ambiente**, que se quitaron en D-86. Está en `Inv-Form`, `Inv-Detalle`, `Inv-Listado`, `Cat-Catalogos` y `Solicitud-Paso2`.
   - No tienen el **forti** de red y VLAN (D-83) ni el catálogo *Forti* en Catálogos.
   - Faltan los cambios menores acordados para hacerse directamente en el código (D-81, D-83): varios respaldos por base de datos, `ubicacion` del host físico, `dependencia_id` del usuario y nombre de usuario editable en Mi cuenta.
