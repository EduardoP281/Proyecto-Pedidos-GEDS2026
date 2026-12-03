# Proyecto Pedidos — Backend

El backend está organizado por capas: rutas HTTP y middleware, casos de uso, entidades/reglas de dominio y repositorios SQLite. La interfaz existente se mantiene sin cambios.

## Modelo de datos

SQLite crea/migra el esquema al iniciar. `users` guarda credenciales con hash y el rol; `clients`, `drivers` y `administrators` extienden a cada usuario mediante una relación uno-a-uno. `orders` relaciona al cliente y al repartidor; `order_items` conserva cada línea del pedido y `order_status_history` audita cambios de estado y asignaciones. Los registros de pedidos anteriores se conservan y se migran a historial y líneas relacionales. Claves foráneas, restricciones, transacciones, WAL y `busy_timeout` protegen las operaciones y la consistencia.

## Inicio local

En `backend`, copia `.env.example` a `.env`, configura `JWT_SECRET` con al menos 32 bytes aleatorios y ejecuta `npm ci`. Después ejecuta `npm run create-admin` con `ADMIN_NAME`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` configurados en `.env`; finalmente inicia con `npm run dev`. Para crear el primer administrador también puedes configurar esas variables en el entorno del proceso. No existe registro público de administradores.

Contraseñas se almacenan con scrypt; el acceso REST usa JWT Bearer de una hora. En producción `JWT_SECRET` es obligatorio. Mantén `.env` y sus credenciales fuera del repositorio.

## API REST

Todas las respuestas siguen `{ success, data }` y los errores incluyen `code`, `message` y `correlationId`. Las rutas protegidas requieren `Authorization: Bearer <token>`.

| Operación | Rutas | Permisos |
|---|---|---|
| Registro e inicio de sesión | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` | Registro de clientes público; sesión válida para `/me` |
| Clientes | `GET/POST /api/clients`, `GET/PUT/PATCH/DELETE /api/clients/:id` | Admin gestiona todos; cliente consulta/edita su perfil |
| Clientes e historial | `GET /api/clients/:id/orders` | Admin o el cliente titular |
| Repartidores | `GET/POST /api/drivers`, `GET/PUT/PATCH/DELETE /api/drivers/:id` | Admin gestiona; repartidor consulta/edita datos básicos propios |
| Administradores | `GET/POST /api/admins`, `DELETE /api/admins/:id` | Solo admin; no permite eliminar el último ni la propia sesión |
| Pedidos | `GET/POST /api/orders`, `GET/PUT/PATCH/DELETE /api/orders/:id` | Admin ve/gestiona; cliente ve los propios; repartidor ve los asignados |
| Reparto e historial | `PATCH /api/orders/:id/assign`, `PATCH /api/orders/:id/status`, `GET /api/orders/:id/history` | Asignación admin; el repartidor asignado actualiza entrega; historial según acceso al pedido |
| Catálogo | `GET /api/products`, `GET /api/categories`; escrituras existentes | Lectura pública; escritura solo admin |

El checkout de invitados se conserva en `POST /api/orders` sin token; los pedidos invitados no se vinculan a una cuenta. Pedidos registrados toman nombre, correo, teléfono y dirección del perfil para impedir suplantación. Los cambios de dirección requieren `version` actual para detectar escrituras obsoletas. Solo se puede eliminar un pedido en estado `CREADO`; la eliminación repone el inventario en la misma transacción. Los demás estados conservan su historial.

Registro de cliente: `name`, `email`, `password`, `phone` y `address` con `street`, `exteriorNumber`, `neighborhood`, `city`, `state` y `postalCode`. El teléfono se valida en formato internacional E.164 y el código postal como cinco dígitos (México). Son validaciones de formato, no una confirmación contra compañías telefónicas o un servicio geográfico externo.

## Eventos y observabilidad

`GET /health/live` verifica el proceso; `GET /health/ready` verifica SQLite. Cada respuesta HTTP incorpora `X-Correlation-ID`; las solicitudes pueden proporcionar uno válido. Los logs JSON incluyen ruta, estado, duración y correlación.

WebSocket en `/ws` requiere un JWT válido como parámetro `token` y acepta `correlationId`. Emite `connection.ready` y `order:status_updated` únicamente a administradores y a clientes/repartidores vinculados con el pedido. En despliegues públicos utiliza HTTPS/WSS para proteger tokens y tráfico.

## CI y despliegue

GitHub Actions ejecuta `npm ci` y `npm test` en el backend y construye el frontend para pushes y pull requests a `main`. `docker compose up --build` despliega solo la API, conserva SQLite en el volumen `pedidos-data` y espera a `/health/ready`. Define `JWT_SECRET`, `CORS_ORIGIN` y opcionalmente `API_PORT` en `.env` desde `.env.example`. Crea el administrador inicial con `docker compose run --rm -e ADMIN_NAME="Administrador" -e ADMIN_EMAIL="admin@example.com" -e ADMIN_PASSWORD="<secreto>" backend npm run create-admin`.

Para ejecutar el frontend, copia `frontend/.env.example` a `frontend/.env`, instala dependencias con `npm ci` y ejecuta `npm run dev` dentro de `frontend`. `VITE_API_URL` debe apuntar al endpoint `/api` del backend. La interfaz permite registrar clientes e iniciar sesión, crear pedidos como invitado o con una cuenta, consultar pedidos y actualizar estados según el rol. Incluye `X-Correlation-ID` en peticiones HTTP, usa el token de sesión para rutas protegidas y abre WebSocket autenticado para pedidos. Ante fallos transitorios intenta reconectarse con espera incremental; el indicador de estado muestra si la API y las notificaciones están conectadas. El administrador inicial se crea siguiendo el comando anterior.

SQLite y WebSocket son locales a una instancia. Para alta disponibilidad con varias réplicas se debe migrar a una base de datos compartida y distribuir eventos mediante un broker/pub-sub.

## Pruebas

Desde `backend`, ejecuta `npm test`. La suite cubre validaciones, hashing/login, permisos por rol, concurrencia, transacciones de pedidos, asignaciones, historial, health checks y eventos WebSocket.
