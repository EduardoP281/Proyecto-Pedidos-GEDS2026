import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { WebSocket } from 'ws';

import { createRepositories } from '../src/infrastructure/repositories/repositoryFactory.js';
import { createCategory } from '../src/application/usecases/categoryUseCases.js';
import { createProduct } from '../src/application/usecases/productUseCases.js';
import { createOrder, deleteOrder, updateOrderStatus } from '../src/application/usecases/orderUseCases.js';
import { ORDER_STATUS } from '../src/domain/orderStatus.js';
import { USER_ROLE } from '../src/domain/roles.js';
import {
  createManagedIdentity,
  login,
  registerClient,
} from '../src/application/usecases/identityUseCases.js';
import { createBackendServer } from '../src/server.js';

const createTestContext = () => createRepositories({ dbPath: ':memory:' });

test('createCategory validates names', async () => {
  const { categoryRepository } = createTestContext();

  const created = await createCategory(categoryRepository, { name: 'Electrónica' });

  assert.equal(created.name, 'Electrónica');
  assert.ok(created.id);
});

test('createProduct enforces price and stock validation', async () => {
  const { productRepository } = createTestContext();

  await assert.rejects(
    () => createProduct(productRepository, { name: 'Mouse', categoryId: 'cat-1', price: 0, stock: 2 }),
    /mayor a 0/
  );

  await assert.rejects(
    () => createProduct(productRepository, { name: 'Teclado', categoryId: 'cat-1', price: 15, stock: -1 }),
    /no puede ser menor a 0/
  );
});

test('createProduct accepts snake_case category ids from the web client', async () => {
  const { productRepository } = createTestContext();

  const product = await createProduct(productRepository, {
    name: 'Mouse USB',
    category_id: 'cat-1',
    price: 12.5,
    stock: 7,
  });

  assert.equal(product.categoryId, 'cat-1');
  assert.equal(product.stock, 7);
});

test('createOrder decrements stock atomically and assigns initial status', async () => {
  const { productRepository, orderRepository, transactionManager } = createTestContext();

  const product = await productRepository.create({
    id: 'prod-100',
    name: 'Camisa',
    description: 'Algodón',
    categoryId: 'cat-1',
    price: 30,
    stock: 5,
  });

  const order = await createOrder(
    { productRepository, orderRepository, transactionManager },
    {
      customerName: 'Juan Pérez',
      customerEmail: 'juan@demo.com',
      items: [{ productId: product.id, quantity: 2 }],
    }
  );

  assert.equal(order.status, ORDER_STATUS.CREADO);
  assert.equal(order.total, 67.8);

  const updatedProduct = await productRepository.getById(product.id);
  assert.equal(updatedProduct.stock, 3);
});

test('createOrder accepts snake_case client payloads and decrements stock', async () => {
  const { productRepository, orderRepository, transactionManager } = createTestContext();

  const product = await productRepository.create({
    id: 'prod-102',
    name: 'Saco',
    description: 'Algodón',
    categoryId: 'cat-1',
    price: 40,
    stock: 4,
  });

  const order = await createOrder(
    { productRepository, orderRepository, transactionManager },
    {
      customer_name: 'Ana García',
      customer_email: 'ana@demo.com',
      items: [{ product_id: product.id, quantity: 2 }],
    }
  );

  assert.equal(order.status, ORDER_STATUS.CREADO);
  assert.equal(order.total, 90.4);

  const updatedProduct = await productRepository.getById(product.id);
  assert.equal(updatedProduct.stock, 2);
});

test('createOrder rejects stock overflow', async () => {
  const { productRepository, orderRepository, transactionManager } = createTestContext();

  const product = await productRepository.create({
    id: 'prod-101',
    name: 'Pantalón',
    description: 'Urban',
    categoryId: 'cat-1',
    price: 50,
    stock: 1,
  });

  await assert.rejects(
    () => createOrder(
      { productRepository, orderRepository, transactionManager },
      {
        customerName: 'Ana García',
        customerEmail: 'ana@demo.com',
        items: [{ productId: product.id, quantity: 2 }],
      }
    ),
    /stock suficiente/
  );
});

test('createOrder rolls back every stock reservation when one line fails', async () => {
  const { productRepository, orderRepository, transactionManager } = createTestContext();
  await productRepository.create({
    id: 'prod-first-line',
    name: 'Producto disponible',
    categoryId: 'cat-1',
    price: 8,
    stock: 3,
  });
  await productRepository.create({
    id: 'prod-second-line',
    name: 'Producto limitado',
    categoryId: 'cat-1',
    price: 4,
    stock: 1,
  });

  await assert.rejects(() => createOrder(
    { productRepository, orderRepository, transactionManager },
    {
      customerName: 'Cliente',
      customerEmail: 'cliente@example.com',
      items: [
        { productId: 'prod-first-line', quantity: 2 },
        { productId: 'prod-second-line', quantity: 2 },
      ],
    }
  ));

  assert.equal((await productRepository.getById('prod-first-line')).stock, 3);
  assert.equal((await productRepository.getById('prod-second-line')).stock, 1);
  assert.equal((await orderRepository.list()).length, 0);
});

test('deleting a draft order restores stock atomically', async () => {
  const { productRepository, orderRepository, transactionManager } = createTestContext();
  const product = await productRepository.create({
    id: 'prod-delete',
    name: 'Producto para cancelar',
    categoryId: 'cat-1',
    price: 12,
    stock: 3,
  });
  const order = await createOrder(
    { productRepository, orderRepository, transactionManager },
    {
      customerName: 'Cliente',
      customerEmail: 'cliente@example.com',
      items: [{ productId: product.id, quantity: 2 }],
    }
  );
  assert.equal((await productRepository.getById(product.id)).stock, 1);

  await deleteOrder(orderRepository, transactionManager, order.id);

  assert.equal(await orderRepository.getById(order.id), null);
  assert.equal((await productRepository.getById(product.id)).stock, 3);
});

test('createOrder serializes concurrent stock reservations', async () => {
  const { productRepository, orderRepository, transactionManager } = createTestContext();
  const product = await productRepository.create({
    id: 'prod-concurrent',
    name: 'Producto limitado',
    categoryId: 'cat-1',
    price: 10,
    stock: 1,
  });
  const payload = {
    customerName: 'Cliente',
    customerEmail: 'cliente@example.com',
    items: [{ productId: product.id, quantity: 1 }],
  };

  const results = await Promise.allSettled([
    createOrder({ productRepository, orderRepository, transactionManager }, payload),
    createOrder({ productRepository, orderRepository, transactionManager }, payload),
  ]);

  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  assert.equal((await productRepository.getById(product.id)).stock, 0);
  assert.equal((await orderRepository.list()).length, 1);
});

test('concurrent order status transitions reject stale writes', async () => {
  const { orderRepository } = createTestContext();
  const order = await orderRepository.create({
    id: 'order-concurrent',
    customerName: 'Cliente',
    customerEmail: 'cliente@example.com',
    status: ORDER_STATUS.CREADO,
    subtotal: 10,
    iva: 1.3,
    total: 11.3,
    items: [],
  });

  const results = await Promise.allSettled([
    updateOrderStatus(orderRepository, order.id, ORDER_STATUS.PAGADO),
    updateOrderStatus(orderRepository, order.id, ORDER_STATUS.CANCELADO),
  ]);

  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  assert.equal(results.find((result) => result.status === 'rejected').reason.statusCode, 409);
});

test('client registration hashes credentials and validates complete contact details', async () => {
  const { identityRepository } = createTestContext();
  const payload = {
    name: 'Cliente de prueba',
    email: 'cliente@example.com',
    password: 'clave-segura-123',
    phone: '+525512345678',
    address: {
      street: 'Av. Reforma',
      exteriorNumber: '100',
      neighborhood: 'Centro',
      city: 'Ciudad de México',
      state: 'CDMX',
      postalCode: '06000',
    },
  };

  const client = await registerClient(identityRepository, payload);
  const user = identityRepository.getUserByEmail(payload.email);
  assert.equal(client.email, payload.email);
  assert.equal(client.phone, payload.phone);
  assert.notEqual(user.passwordHash, payload.password);
  assert.equal((await login(identityRepository, payload)).user.role, USER_ROLE.CLIENT);

  await assert.rejects(
    () => registerClient(identityRepository, { ...payload, email: 'otra@example.com', phone: '5551234567' }),
    /formato internacional/
  );
  await assert.rejects(
    () => registerClient(identityRepository, { ...payload, email: 'otra@example.com', address: {} }),
    /dirección requiere/
  );
});

test('SQLite migrates existing order snapshots into related items and history', async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'pedidos-migration-'));
  const dbPath = path.join(directory, 'legacy.db');
  const legacyDb = new Database(dbPath);
  legacyDb.exec(`
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT);
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, category_id TEXT NOT NULL,
      price REAL NOT NULL, stock INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT
    );
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, customer_name TEXT NOT NULL, customer_email TEXT NOT NULL,
      status TEXT NOT NULL, subtotal REAL NOT NULL, iva REAL NOT NULL, total REAL NOT NULL,
      items TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT
    );
    INSERT INTO products VALUES ('legacy-product', 'Producto antiguo', '', 'cat-1', 5, 2, '2026-01-01', NULL);
    INSERT INTO orders VALUES (
      'legacy-order', 'Cliente antiguo', 'legacy@example.com', 'CREADO', 10, 1.3, 11.3,
      '[{"productId":"legacy-product","productName":"Producto antiguo","quantity":2,"unitPrice":5,"lineTotal":10}]',
      '2026-01-02', NULL
    );
  `);
  legacyDb.close();

  const repositories = createRepositories({ dbPath });
  context.after(async () => {
    repositories.close();
    await rm(directory, { recursive: true, force: true });
  });

  const migratedOrder = await repositories.orderRepository.getById('legacy-order');
  assert.equal(migratedOrder.items.length, 1);
  assert.equal(migratedOrder.items[0].productId, 'legacy-product');
  assert.equal(repositories.orderRepository.getHistory('legacy-order').length, 1);
  assert.equal(repositories.identityRepository.db.pragma('foreign_key_check').length, 0);
});

test('health probes and order status events propagate correlation IDs', async (context) => {
  const repositories = createRepositories({ dbPath: ':memory:' });
  const administrator = await createManagedIdentity(repositories.identityRepository, {
    name: 'Administrador',
    email: 'admin@example.com',
    password: 'clave-admin-segura',
  }, USER_ROLE.ADMIN);
  const adminSession = await login(repositories.identityRepository, {
    email: administrator.email,
    password: 'clave-admin-segura',
  });
  const runtime = createBackendServer({ repositories });
  await new Promise((resolve) => runtime.server.listen(0, '127.0.0.1', resolve));
  const address = runtime.server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  let socket;

  context.after(async () => {
    socket?.close();
    runtime.orderEventHub.close();
    await new Promise((resolve) => runtime.server.close(resolve));
    repositories.close();
  });

  const liveness = await fetch(`${baseUrl}/health/live`);
  assert.equal(liveness.status, 200);
  assert.equal(liveness.headers.get('X-Correlation-ID')?.length, 36);

  const readiness = await fetch(`${baseUrl}/health/ready`);
  assert.equal(readiness.status, 200);
  assert.equal((await readiness.json()).data.status, 'ready');

  repositories.healthCheck = () => false;
  const unavailable = await fetch(`${baseUrl}/health/ready`);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).error.code, 'NOT_READY');
  repositories.healthCheck = () => true;

  const correlationId = 'c0ffee00-0000-4000-8000-000000000001';
  socket = new WebSocket(
    `ws://127.0.0.1:${address.port}/ws?correlationId=${correlationId}&token=${encodeURIComponent(adminSession.token)}`
  );
  const queuedMessages = [];
  const pendingMessages = [];
  socket.on('message', (message) => {
    const resolve = pendingMessages.shift();
    if (resolve) {
      resolve(JSON.parse(message.toString()));
    } else {
      queuedMessages.push(JSON.parse(message.toString()));
    }
  });
  await once(socket, 'open');

  const nextMessage = () => queuedMessages.length > 0
    ? Promise.resolve(queuedMessages.shift())
    : new Promise((resolve) => pendingMessages.push(resolve));
  assert.equal((await nextMessage()).correlationId, correlationId);

  const order = await repositories.orderRepository.create({
    id: 'order-event',
    customerName: 'Cliente',
    customerEmail: 'cliente@example.com',
    status: ORDER_STATUS.CREADO,
    subtotal: 10,
    iva: 1.3,
    total: 11.3,
    items: [],
  });
  const response = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Correlation-ID': correlationId,
      Authorization: `Bearer ${adminSession.token}`,
    },
    body: JSON.stringify({ status: ORDER_STATUS.PAGADO }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Correlation-ID'), correlationId);

  const event = await nextMessage();
  assert.equal(event.event, 'order:status_updated');
  assert.equal(event.correlationId, correlationId);
  assert.equal(event.data.status, ORDER_STATUS.PAGADO);
});

test('REST identity, role permissions, order assignment and history work together', async (context) => {
  const repositories = createRepositories({ dbPath: ':memory:' });
  const runtime = createBackendServer({ repositories });
  await new Promise((resolve) => runtime.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${runtime.server.address().port}/api`;
  const address = {
    street: 'Av. Reforma',
    exteriorNumber: '100',
    neighborhood: 'Centro',
    city: 'Ciudad de México',
    state: 'CDMX',
    postalCode: '06000',
  };
  const client = await registerClient(repositories.identityRepository, {
    name: 'Cliente uno',
    email: 'cliente-uno@example.com',
    password: 'clave-cliente-segura',
    phone: '+525512345678',
    address,
  });
  const otherClient = await registerClient(repositories.identityRepository, {
    name: 'Cliente dos',
    email: 'cliente-dos@example.com',
    password: 'clave-cliente-segura',
    phone: '+525512345679',
    address,
  });
  const admin = await createManagedIdentity(repositories.identityRepository, {
    name: 'Administrador',
    email: 'admin-rbac@example.com',
    password: 'clave-admin-segura',
  }, USER_ROLE.ADMIN);
  const clientSession = await login(repositories.identityRepository, {
    email: client.email,
    password: 'clave-cliente-segura',
  });
  const adminSession = await login(repositories.identityRepository, {
    email: admin.email,
    password: 'clave-admin-segura',
  });

  context.after(async () => {
    runtime.orderEventHub.close();
    await new Promise((resolve) => runtime.server.close(resolve));
    repositories.close();
  });

  const request = (path, { token, method = 'GET', body } = {}) => fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  assert.equal((await request('/clients')).status, 401);
  assert.equal((await request('/clients', { token: 'invalid.token.signature' })).status, 401);
  assert.equal((await request(`/clients/${otherClient.id}`, { token: clientSession.token })).status, 403);
  assert.equal((await request('/clients', { token: clientSession.token })).status, 403);
  assert.equal((await request('/products', {
    token: clientSession.token,
    method: 'POST',
    body: {
      name: 'Producto sin permiso',
      categoryId: 'cat-1',
      price: 2,
      stock: 1,
    },
  })).status, 403);
  assert.equal((await request('/admins', { token: adminSession.token })).status, 200);
  assert.equal((await request('/users', { token: adminSession.token })).status, 200);
  const selfClient = await request(`/clients/${client.id}`, { token: clientSession.token });
  assert.equal(selfClient.status, 200);
  const clientUpdate = await request(`/clients/${client.id}`, {
    token: clientSession.token,
    method: 'PATCH',
    body: { phone: '+525512345681' },
  });
  assert.equal(clientUpdate.status, 200);
  assert.equal((await clientUpdate.json()).data.phone, '+525512345681');

  const driverResponse = await request('/drivers', {
    token: adminSession.token,
    method: 'POST',
    body: {
      name: 'Repartidor',
      email: 'repartidor@example.com',
      password: 'clave-repartidor-segura',
      phone: '+525512345680',
    },
  });
  assert.equal(driverResponse.status, 201);
  const driver = (await driverResponse.json()).data;
  const driverSession = await login(repositories.identityRepository, {
    email: driver.email,
    password: 'clave-repartidor-segura',
  });

  await repositories.productRepository.create({
    id: 'prod-rbac',
    name: 'Producto',
    categoryId: 'cat-1',
    price: 20,
    stock: 5,
  });
  const createdOrder = await request('/orders', {
    token: clientSession.token,
    method: 'POST',
    body: { items: [{ productId: 'prod-rbac', quantity: 2 }] },
  });
  assert.equal(createdOrder.status, 201);
  const order = (await createdOrder.json()).data;
  assert.equal(order.clientId, client.id);
  assert.equal(order.deliveryPhone, '+525512345681');
  assert.equal((await request('/orders/my-orders', { token: clientSession.token })).status, 200);
  assert.equal((await repositories.productRepository.getById('prod-rbac')).stock, 3);

  const orderView = await request(`/orders/${order.id}`, { token: clientSession.token });
  assert.equal(orderView.status, 200);
  const orderVersion = (await orderView.json()).data.version;
  const orderUpdate = await request(`/orders/${order.id}`, {
    token: clientSession.token,
    method: 'PUT',
    body: { version: orderVersion, deliveryPhone: '+525512345682' },
  });
  assert.equal(orderUpdate.status, 200);
  const staleUpdate = await request(`/orders/${order.id}`, {
    token: clientSession.token,
    method: 'PATCH',
    body: { version: orderVersion, deliveryPhone: '+525512345683' },
  });
  assert.equal(staleUpdate.status, 409);

  const forbiddenStatus = await request(`/orders/${order.id}/status`, {
    token: clientSession.token,
    method: 'PATCH',
    body: { status: ORDER_STATUS.PAGADO },
  });
  assert.equal(forbiddenStatus.status, 403);

  for (const status of [ORDER_STATUS.PAGADO, ORDER_STATUS.EN_PREPARACION]) {
    const response = await request(`/orders/${order.id}/status`, {
      token: adminSession.token,
      method: 'PATCH',
      body: { status },
    });
    assert.equal(response.status, 200);
  }

  const assigned = await request(`/orders/${order.id}/assign`, {
    token: adminSession.token,
    method: 'PATCH',
    body: { driverId: driver.id },
  });
  assert.equal(assigned.status, 200);
  assert.equal((await assigned.json()).data.driverId, driver.id);
  assert.equal((await request(`/orders/${order.id}/accept`, {
    token: driverSession.token,
    method: 'POST',
  })).status, 409);
  assert.equal((await request('/orders', { token: driverSession.token })).status, 200);
  assert.equal((await request(`/drivers/${driver.id}`, {
    token: adminSession.token,
    method: 'DELETE',
  })).status, 409);
  assert.equal((await request(`/drivers/${driver.id}`, {
    token: adminSession.token,
    method: 'PATCH',
    body: { isActive: false },
  })).status, 409);

  for (const status of [ORDER_STATUS.EN_CAMINO, ORDER_STATUS.ENTREGADO]) {
    const response = await request(`/orders/${order.id}/status`, {
      token: driverSession.token,
      method: 'PATCH',
      body: { status },
    });
    assert.equal(response.status, 200);
  }
  assert.equal(repositories.identityRepository.getDriverById(driver.id).isAvailable, true);

  const history = await request(`/orders/${order.id}/history`, { token: clientSession.token });
  assert.equal(history.status, 200);
  const events = (await history.json()).data;
  assert.equal(events.filter((event) => event.eventType === 'STATUS').length, 5);
  assert.equal(events.filter((event) => event.eventType === 'ASSIGNMENT').length, 1);

  const clientList = await request('/clients', { token: adminSession.token });
  assert.equal(clientList.status, 200);
  assert.equal((await clientList.json()).data.length, 2);
  const deleteClient = await request(`/clients/${otherClient.id}`, {
    token: adminSession.token,
    method: 'DELETE',
  });
  assert.equal(deleteClient.status, 204);
  assert.equal((await request(`/clients/${otherClient.id}`, { token: adminSession.token })).status, 404);

  const deleteDriver = await request(`/drivers/${driver.id}`, {
    token: adminSession.token,
    method: 'DELETE',
  });
  assert.equal(deleteDriver.status, 204);
});
