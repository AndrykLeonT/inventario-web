# Balanceo de carga: opciones para el proyecto

Basado en «Práctica 5 · Cómo montar el balanceo en su proyecto» (Aplicaciones Web II). Es una propuesta: **nada de esto está implementado**.

## 1. Qué ya cumple el sistema

| Requisito de la práctica | Estado | Detalle |
|---|---|---|
| Una sola base de datos para los dos nodos | Cumple | Un solo servicio `db` |
| La sesión sobrevive al cambio de nodo | Cumple | Se guarda en la tabla `sesion`, no en memoria |
| Ruta de salud que revise algo real | Cumple | `/api/health` consulta la base y responde 503 si falla |
| Balanceador Nginx | A medias | El proxy ya es Nginx, pero envía todo a un solo `web` y un solo `api` |
| Dos nodos con la aplicación | Falta | Duplicar `web` y `api` |
| Identificar qué nodo atendió | Falta | Cabecera `X-Nodo` |
| Comparar dos algoritmos, tirar un nodo y medir | Falta | Apache Bench |

## 2. Cómo se montaría

```
                    ┌──────────────┐     ┌─ nodo 1: web1 + api1 ─┐
 navegador ──HTTPS──│ proxy (Nginx)│─────┤                       ├──── db (una sola)
                    └──────────────┘     └─ nodo 2: web2 + api2 ─┘
```

Cada nodo es un par `web` + `api` con la misma imagen. Solo cambia su nombre.

```nginx
upstream web_nodos {
    zone web_nodos 64k;
    # least_conn;   # o ip_hash;  (sin ninguna línea: turnos, round robin)
    server web1:3000 max_fails=2 fail_timeout=10s;
    server web2:3000 max_fails=2 fail_timeout=10s;
}
# upstream api_nodos: igual, con api1 y api2

server {
    # Para ver quién atendió (F12 > Red).
    add_header X-Nodo $upstream_addr always;

    location /api/ { proxy_pass http://api_nodos; }
    location /     { proxy_pass http://web_nodos; }
}
```

### Cuidados propios de este proyecto

1. **No pongas `add_header` dentro de `location`, como hace la plantilla de la práctica.** En Nginx eso anula las cabeceras de seguridad heredadas del `server` (HSTS, `X-Frame-Options` y las demás, D-107). Va en el `server`.
2. **`$host` se puede quedar.** La práctica pide `$http_host`, pero aquí el sitio se arma con `PUBLIC_ORIGIN` y `ORIGIN`, y el inicio de sesión ya funciona con el puerto 9443.
3. **Límite de intentos por IP:** vive en la memoria de cada API, así que con dos nodos puede llegar al doble (20 en cada uno). El bloqueo de la cuenta no cambia, porque vive en la base.
4. **Limpieza de sesiones vencidas:** correría en los dos nodos. No hace daño.
5. **Migraciones:** `db-init` sigue corriendo una sola vez antes de las API.
6. **Arranque:** con `upstream`, Nginx resuelve los nombres al arrancar. Si al reiniciar un nodo se queda con la dirección anterior, se reinicia el proxy, o se usa `server web1:3000 resolve;` (requiere Nginx 1.27.3 o posterior).

## 3. Alternativas

### Cómo activarlo

| Opción | A favor | En contra |
|---|---|---|
| **A. Archivo aparte `compose.balanceo.yaml` (recomendada)** | El despliegue normal no cambia; se enciende solo para la práctica y las mediciones | Hay que mantener una segunda plantilla de Nginx |
| B. Dos nodos siempre | Si cae un nodo, el sistema sigue | Más memoria y más complejo de desplegar; sigue habiendo un solo servidor y una sola base |
| C. `docker compose up --scale api=2` | Casi sin configuración | No permite identificar bien cada nodo ni mostrar direcciones propias en el informe |
| D. Máquinas virtuales o tres computadoras | Cada nodo tiene su IP real | Mucho más trabajo y certificados |

### Qué duplicar

| Opción | Comentario |
|---|---|
| **`web` y `api` (recomendada)** | Es la aplicación completa, como pide la práctica |
| Solo `api` | Más simple, pero el nodo sería medio sistema |

### Algoritmo

| Algoritmo | Cómo reparte | Cuándo conviene |
|---|---|---|
| **Round robin (por omisión)** | Uno y uno | Nodos iguales; fácil de demostrar |
| **`least_conn`** | Al que tenga menos peticiones abiertas | Hay peticiones lentas, como exportar |
| `ip_hash` | Cada IP va siempre al mismo nodo | No hace falta aquí, porque la sesión está en la base |

Para la práctica: comparar **round robin** y **least_conn**. Con `ip_hash`, una prueba lanzada desde un solo equipo cae entera en un nodo.

## 4. Medición

```bash
ab -n 1000 -c 20 https://inventario.localhost:9443/api/health
```

- Medir: un nodo solo, dos nodos con round robin, dos con `least_conn`, y apagando un nodo a la mitad (`docker compose stop api1`).
- Anotar peticiones por segundo y percentiles 50, 90 y 99.
- Para rutas con sesión se envía la cookie con `-C`.
- `ab` no viene con Windows: se puede correr desde un contenedor.
- En una sola computadora, los dos nodos comparten procesador: **no esperes el doble de velocidad**. Lo que sí se demuestra es el reparto y que el sistema sigue si cae un nodo.

## 5. Recomendación y orden

1. Opción A, duplicando `web` y `api`.
2. Cabecera `X-Nodo` en el `server`.
3. Comparar round robin y `least_conn`.
4. Juntarlo con HT-26, para medir con uno y con dos nodos.

Relacionado: la pregunta abierta P-85 (alta disponibilidad). Este montaje protege de la caída de un nodo, no del servidor completo.
