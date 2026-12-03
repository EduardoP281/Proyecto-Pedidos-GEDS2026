import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { CategoryRepository, ProductRepository, OrderRepository } from '../../application/contracts/repositories.js';
import { USER_ROLE } from '../../domain/roles.js';
import { DomainConflictError } from '../../utils/errors.js';

const resolveDbPath = (dbPath) => {
  if (!dbPath || dbPath === ':memory:') {
    return ':memory:';
  }

  const filePath = dbPath ?? './data/pedidos.db';
  const absolutePath = path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  return absolutePath;
};

export class SqliteConnection {
  constructor(dbPath) {
    this.dbPath = resolveDbPath(dbPath);
    this.db = new Database(this.dbPath);
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('busy_timeout = 5000');
    this.initialize();
  }

  initialize() {
    const schema = `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL COLLATE NOCASE UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('ADMIN', 'CLIENT', 'DRIVER')),
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        phone TEXT NOT NULL CHECK (length(phone) BETWEEN 9 AND 16 AND substr(phone, 1, 1) = '+'),
        street TEXT NOT NULL,
        exterior_number TEXT NOT NULL,
        interior_number TEXT,
        neighborhood TEXT NOT NULL,
        city TEXT NOT NULL,
        state TEXT NOT NULL,
        postal_code TEXT NOT NULL CHECK (postal_code GLOB '[0-9][0-9][0-9][0-9][0-9]'),
        created_at TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS drivers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        phone TEXT NOT NULL CHECK (length(phone) BETWEEN 9 AND 16 AND substr(phone, 1, 1) = '+'),
        is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS administrators (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        category_id TEXT NOT NULL,
        price REAL NOT NULL CHECK (price > 0),
        stock INTEGER NOT NULL CHECK (stock >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL,
        status TEXT NOT NULL CHECK (
          status IN ('CREADO', 'PAGADO', 'EN_PREPARACION', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO')
        ),
        subtotal REAL NOT NULL CHECK (subtotal >= 0),
        iva REAL NOT NULL CHECK (iva >= 0),
        total REAL NOT NULL CHECK (total >= 0),
        items TEXT NOT NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        driver_id TEXT REFERENCES drivers(id) ON DELETE SET NULL,
        delivery_address TEXT,
        delivery_phone TEXT,
        version INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS order_items (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price REAL NOT NULL CHECK (unit_price >= 0),
        line_total REAL NOT NULL CHECK (line_total >= 0)
      );

      CREATE TABLE IF NOT EXISTS order_status_history (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL DEFAULT 'STATUS' CHECK (event_type IN ('STATUS', 'ASSIGNMENT')),
        previous_status TEXT,
        next_status TEXT NOT NULL,
        changed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        note TEXT,
        created_at TEXT NOT NULL
      );
    `;

    this.db.exec(schema);
    this.ensureColumn('orders', 'client_id', 'TEXT REFERENCES clients(id) ON DELETE SET NULL');
    this.ensureColumn('orders', 'driver_id', 'TEXT REFERENCES drivers(id) ON DELETE SET NULL');
    this.ensureColumn('orders', 'delivery_address', 'TEXT');
    this.ensureColumn('orders', 'delivery_phone', 'TEXT');
    this.ensureColumn('orders', 'version', 'INTEGER NOT NULL DEFAULT 0');
    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS clients_role_guard
      BEFORE INSERT ON clients
      WHEN (SELECT role FROM users WHERE id = NEW.user_id) != 'CLIENT'
      BEGIN SELECT RAISE(ABORT, 'client profile requires a CLIENT user'); END;

      CREATE TRIGGER IF NOT EXISTS drivers_role_guard
      BEFORE INSERT ON drivers
      WHEN (SELECT role FROM users WHERE id = NEW.user_id) != 'DRIVER'
      BEGIN SELECT RAISE(ABORT, 'driver profile requires a DRIVER user'); END;

      CREATE TRIGGER IF NOT EXISTS administrators_role_guard
      BEFORE INSERT ON administrators
      WHEN (SELECT role FROM users WHERE id = NEW.user_id) != 'ADMIN'
      BEGIN SELECT RAISE(ABORT, 'administrator profile requires an ADMIN user'); END;

      CREATE TRIGGER IF NOT EXISTS products_category_guard
      BEFORE INSERT ON products
      WHEN NOT EXISTS (SELECT 1 FROM categories WHERE id = NEW.category_id)
      BEGIN SELECT RAISE(ABORT, 'category does not exist'); END;

      CREATE TRIGGER IF NOT EXISTS products_category_update_guard
      BEFORE UPDATE OF category_id ON products
      WHEN NOT EXISTS (SELECT 1 FROM categories WHERE id = NEW.category_id)
      BEGIN SELECT RAISE(ABORT, 'category does not exist'); END;

      CREATE TRIGGER IF NOT EXISTS categories_delete_guard
      BEFORE DELETE ON categories
      WHEN EXISTS (SELECT 1 FROM products WHERE category_id = OLD.id)
      BEGIN SELECT RAISE(ABORT, 'category still has products'); END;

      CREATE INDEX IF NOT EXISTS idx_orders_client_created ON orders(client_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_driver_created ON orders(driver_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_order_history_order_created ON order_status_history(order_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_users_role_email ON users(role, email);
    `);
    this.migrateOrderHistory();
  }

  migrateOrderHistory() {
    const orders = this.db.prepare(`
      SELECT o.id, o.items, o.status, o.created_at FROM orders o
    `).all();
    const insertHistory = this.db.prepare(`
      INSERT INTO order_status_history (id, order_id, event_type, next_status, created_at)
      VALUES (?, ?, 'STATUS', ?, ?)
    `);
    const insertItem = this.db.prepare(`
      INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const hasItems = this.db.prepare('SELECT 1 FROM order_items WHERE order_id = ? LIMIT 1');
    const hasHistory = this.db.prepare('SELECT 1 FROM order_status_history WHERE order_id = ? LIMIT 1');
    const productExists = this.db.prepare('SELECT 1 FROM products WHERE id = ?');

    const migrate = this.db.transaction(() => {
      for (const order of orders) {
        if (!hasHistory.get(order.id)) {
          insertHistory.run(randomUUID(), order.id, order.status, order.created_at);
        }
        const items = JSON.parse(order.items);
        if (hasItems.get(order.id)) continue;
        for (const item of items) {
          const productId = item.productId && productExists.get(item.productId) ? item.productId : null;
          insertItem.run(
            randomUUID(),
            order.id,
            productId,
            item.productName ?? item.name ?? 'Producto',
            Number(item.quantity ?? item.qty ?? 1),
            Number(item.unitPrice ?? item.price ?? 0),
            Number(item.lineTotal ?? Number(item.unitPrice ?? item.price ?? 0) * Number(item.quantity ?? item.qty ?? 1)),
          );
        }
      }
    });
    migrate();
  }

  ensureColumn(table, column, definition) {
    const columns = this.db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some((entry) => entry.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
}

const mapUser = (row) => row ? ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  isActive: Boolean(row.is_active),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
}) : null;

const mapClient = (row) => row ? ({
  id: row.id,
  userId: row.user_id,
  email: row.email,
  name: row.name,
  phone: row.phone,
  address: {
    street: row.street,
    exteriorNumber: row.exterior_number,
    interiorNumber: row.interior_number,
    neighborhood: row.neighborhood,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
  },
  isActive: Boolean(row.is_active),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
}) : null;

const mapDriver = (row) => row ? ({
  id: row.id,
  userId: row.user_id,
  email: row.email,
  name: row.name,
  phone: row.phone,
  isAvailable: Boolean(row.is_available),
  isActive: Boolean(row.is_active),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
}) : null;

export class SqliteIdentityRepository {
  constructor(db) {
    this.db = db;
  }

  getUserById(id) {
    return mapUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  }

  getUserByEmail(email) {
    const row = this.db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);
    return row ? { ...mapUser(row), passwordHash: row.password_hash } : null;
  }

  createClient({ user, client }) {
    const create = this.db.transaction(() => {
      this.db.prepare(
        'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(user.id, user.email, user.name, user.passwordHash, USER_ROLE.CLIENT, user.createdAt);
      this.db.prepare(`
        INSERT INTO clients (
          id, user_id, phone, street, exterior_number, interior_number,
          neighborhood, city, state, postal_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        client.id,
        user.id,
        client.phone,
        client.address.street,
        client.address.exteriorNumber,
        client.address.interiorNumber ?? null,
        client.address.neighborhood,
        client.address.city,
        client.address.state,
        client.address.postalCode,
        user.createdAt,
      );
    });
    create();
    return this.getClientById(client.id);
  }

  listClients() {
    return this.db.prepare(`
      SELECT c.*, u.email, u.name, u.is_active, u.updated_at
      FROM clients c JOIN users u ON u.id = c.user_id
      ORDER BY c.created_at DESC
    `).all().map(mapClient);
  }

  getClientById(id) {
    return mapClient(this.db.prepare(`
      SELECT c.*, u.email, u.name, u.is_active, u.updated_at
      FROM clients c JOIN users u ON u.id = c.user_id
      WHERE c.id = ?
    `).get(id));
  }

  getClientByUserId(userId) {
    const client = this.db.prepare('SELECT id FROM clients WHERE user_id = ?').get(userId);
    return client ? this.getClientById(client.id) : null;
  }

  updateClient(id, { user, client }) {
    const update = this.db.transaction(() => {
      const current = this.getClientById(id);
      if (!current) return null;
      this.db.prepare('UPDATE users SET name = ?, email = ?, is_active = ?, updated_at = ? WHERE id = ?')
        .run(user.name, user.email, Number(user.isActive), user.updatedAt, current.userId);
      this.db.prepare(`
        UPDATE clients SET phone = ?, street = ?, exterior_number = ?, interior_number = ?,
          neighborhood = ?, city = ?, state = ?, postal_code = ?, updated_at = ?
        WHERE id = ?
      `).run(
        client.phone,
        client.address.street,
        client.address.exteriorNumber,
        client.address.interiorNumber ?? null,
        client.address.neighborhood,
        client.address.city,
        client.address.state,
        client.address.postalCode,
        user.updatedAt,
        id,
      );
      return this.getClientById(id);
    });
    return update();
  }

  deleteClient(id) {
    const result = this.db.prepare(
      'DELETE FROM users WHERE id = (SELECT user_id FROM clients WHERE id = ?)'
    ).run(id);
    return result.changes > 0;
  }

  createDriver({ user, driver }) {
    const create = this.db.transaction(() => {
      this.db.prepare(
        'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(user.id, user.email, user.name, user.passwordHash, USER_ROLE.DRIVER, user.createdAt);
      this.db.prepare(
        'INSERT INTO drivers (id, user_id, phone, is_available, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(driver.id, user.id, driver.phone, Number(driver.isAvailable), user.createdAt);
    });
    create();
    return this.getDriverById(driver.id);
  }

  listDrivers() {
    return this.db.prepare(`
      SELECT d.*, u.email, u.name, u.is_active, u.updated_at
      FROM drivers d JOIN users u ON u.id = d.user_id
      ORDER BY d.created_at DESC
    `).all().map(mapDriver);
  }

  getDriverById(id) {
    return mapDriver(this.db.prepare(`
      SELECT d.*, u.email, u.name, u.is_active, u.updated_at
      FROM drivers d JOIN users u ON u.id = d.user_id
      WHERE d.id = ?
    `).get(id));
  }

  getDriverByUserId(userId) {
    const driver = this.db.prepare('SELECT id FROM drivers WHERE user_id = ?').get(userId);
    return driver ? this.getDriverById(driver.id) : null;
  }

  hasActiveAssignments(driverId) {
    return this.db.prepare(`
      SELECT COUNT(*) AS count FROM orders
      WHERE driver_id = ? AND status NOT IN ('ENTREGADO', 'CANCELADO')
    `).get(driverId).count > 0;
  }

  updateDriver(id, { user, driver }) {
    const update = this.db.transaction(() => {
      const current = this.getDriverById(id);
      if (!current) return null;
      if (driver.isAvailable) {
        const activeAssignments = this.db.prepare(`
          SELECT COUNT(*) AS count FROM orders
          WHERE driver_id = ? AND status NOT IN ('ENTREGADO', 'CANCELADO')
        `).get(id).count;
        if (activeAssignments > 0) {
          throw new DomainConflictError('El repartidor tiene pedidos activos y no puede marcarse disponible.');
        }
      }
      this.db.prepare('UPDATE users SET name = ?, email = ?, is_active = ?, updated_at = ? WHERE id = ?')
        .run(user.name, user.email, Number(user.isActive), user.updatedAt, current.userId);
      this.db.prepare('UPDATE drivers SET phone = ?, is_available = ?, updated_at = ? WHERE id = ?')
        .run(driver.phone, Number(driver.isAvailable), user.updatedAt, id);
      return this.getDriverById(id);
    });
    return update();
  }

  deleteDriver(id) {
    const remove = this.db.transaction(() => {
      const activeAssignments = this.db.prepare(`
        SELECT COUNT(*) AS count FROM orders
        WHERE driver_id = ? AND status NOT IN ('ENTREGADO', 'CANCELADO')
      `).get(id).count;
      if (activeAssignments > 0) {
        throw new DomainConflictError('No se puede eliminar un repartidor con pedidos activos asignados.');
      }
      const result = this.db.prepare(
        'DELETE FROM users WHERE id = (SELECT user_id FROM drivers WHERE id = ?)'
      ).run(id);
      return result.changes > 0;
    });
    return remove();
  }

  createAdministrator({ user, administrator }) {
    const create = this.db.transaction(() => {
      this.db.prepare(
        'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(user.id, user.email, user.name, user.passwordHash, USER_ROLE.ADMIN, user.createdAt);
      this.db.prepare('INSERT INTO administrators (id, user_id, created_at) VALUES (?, ?, ?)')
        .run(administrator.id, user.id, user.createdAt);
    });
    create();
    return mapUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(user.id));
  }

  listAdministrators() {
    return this.db.prepare(`
      SELECT u.id, u.email, u.name, u.role, u.is_active, u.created_at, u.updated_at
      FROM administrators a JOIN users u ON u.id = a.user_id
      ORDER BY a.created_at DESC
    `).all().map(mapUser);
  }

  deleteAdministrator(id) {
    const remove = this.db.transaction(() => {
      const count = this.db.prepare('SELECT COUNT(*) AS count FROM administrators').get().count;
      if (count <= 1) return false;
      return this.db.prepare(
        'DELETE FROM users WHERE id = (SELECT user_id FROM administrators WHERE id = ?)'
      ).run(id).changes > 0;
    });
    return remove();
  }
}

export class SqliteCategoryRepository extends CategoryRepository {
  constructor(db) {
    super();
    this.db = db;
  }

  list() {
    return this.db.prepare('SELECT * FROM categories ORDER BY created_at DESC').all().map((row) => ({
      ...row,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  getById(id) {
    const item = this.db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    if (!item) return null;

    return {
      ...item,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
    };
  }

  create(category) {
    this.db.prepare(
      'INSERT INTO categories (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)' 
    ).run(category.id, category.name, category.createdAt ?? new Date().toISOString(), category.updatedAt ?? null);
    return this.getById(category.id);
  }

  update(category) {
    const result = this.db.prepare(
      'UPDATE categories SET name = ?, updated_at = ? WHERE id = ?'
    ).run(category.name, category.updatedAt ?? new Date().toISOString(), category.id);

    if (result.changes === 0) return null;
    return this.getById(category.id);
  }

  remove(id) {
    const result = this.db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    return result.changes > 0;
  }
}

export class SqliteProductRepository extends ProductRepository {
  constructor(db) {
    super();
    this.db = db;
  }

  list() {
    return this.db.prepare('SELECT * FROM products ORDER BY created_at DESC').all().map((row) => ({
      ...row,
      categoryId: row.category_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  listByCategory(categoryId) {
    return this.db.prepare('SELECT * FROM products WHERE category_id = ? ORDER BY created_at DESC').all(categoryId).map((row) => ({
      ...row,
      categoryId: row.category_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  getById(id) {
    const item = this.db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!item) return null;

    return {
      ...item,
      categoryId: item.category_id,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
    };
  }

  create(product) {
    const category = this.db.prepare('SELECT id FROM categories WHERE id = ?').get(product.categoryId);
    if (!category) {
      this.db.prepare(
        'INSERT INTO categories (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)'
      ).run(product.categoryId, 'Categoría general', new Date().toISOString(), null);
    }
    this.db.prepare(
      'INSERT INTO products (id, name, description, category_id, price, stock, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)' 
    ).run(
      product.id,
      product.name,
      product.description ?? '',
      product.categoryId,
      Number(product.price),
      Number(product.stock),
      product.createdAt ?? new Date().toISOString(),
      product.updatedAt ?? null,
    );
    return this.getById(product.id);
  }

  update(product) {
    const result = this.db.prepare(
      'UPDATE products SET name = ?, description = ?, category_id = ?, price = ?, stock = ?, updated_at = ? WHERE id = ?'
    ).run(
      product.name,
      product.description ?? '',
      product.categoryId,
      Number(product.price),
      Number(product.stock),
      product.updatedAt ?? new Date().toISOString(),
      product.id,
    );

    if (result.changes === 0) return null;
    return this.getById(product.id);
  }

  remove(id) {
    const result = this.db.prepare('DELETE FROM products WHERE id = ?').run(id);
    return result.changes > 0;
  }
}

export class SqliteOrderRepository extends OrderRepository {
  constructor(db) {
    super();
    this.db = db;
  }

  list() {
    return this.db.prepare('SELECT * FROM orders ORDER BY created_at DESC')
      .all().map((row) => this.mapOrder(row));
  }

  listByClient(clientId) {
    return this.db.prepare('SELECT * FROM orders WHERE client_id = ? ORDER BY created_at DESC')
      .all(clientId).map((row) => this.mapOrder(row));
  }

  listByDriver(driverId) {
    return this.db.prepare('SELECT * FROM orders WHERE driver_id = ? ORDER BY created_at DESC')
      .all(driverId).map((row) => this.mapOrder(row));
  }

  listByClientUser(userId) {
    return this.db.prepare(`
      SELECT o.* FROM orders o JOIN clients c ON c.id = o.client_id
      WHERE c.user_id = ? ORDER BY o.created_at DESC
    `).all(userId).map((row) => this.mapOrder(row));
  }

  listByDriverUser(userId) {
    return this.db.prepare(`
      SELECT o.* FROM orders o JOIN drivers d ON d.id = o.driver_id
      WHERE d.user_id = ? ORDER BY o.created_at DESC
    `).all(userId).map((row) => this.mapOrder(row));
  }

  getById(id) {
    const item = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!item) return null;

    return this.mapOrder(item);
  }

  mapOrder(row) {
    const relationalItems = this.db.prepare(
      'SELECT product_id AS productId, product_name AS productName, quantity, unit_price AS unitPrice, line_total AS lineTotal FROM order_items WHERE order_id = ?'
    ).all(row.id);
    const items = relationalItems.length > 0
      ? relationalItems.map((item) => ({
        ...item,
        product_id: item.productId,
        product_name: item.productName,
        unit_price: item.unitPrice,
        subtotal: item.lineTotal,
      }))
      : JSON.parse(row.items).map((item) => ({
        ...item,
        product_id: item.productId ?? item.product_id,
        product_name: item.productName ?? item.product_name,
        unit_price: item.unitPrice ?? item.unit_price,
        subtotal: item.lineTotal ?? item.subtotal,
      }));

    const deliveryAddress = row.delivery_address ? JSON.parse(row.delivery_address) : null;
    const deliveryAddressText = deliveryAddress
      ? [deliveryAddress.street, deliveryAddress.exteriorNumber, deliveryAddress.interiorNumber,
        deliveryAddress.neighborhood, deliveryAddress.city, deliveryAddress.state]
        .filter(Boolean).join(', ')
      : null;
    const client = row.client_id
      ? this.db.prepare(`
          SELECT c.id, c.phone, c.street, c.exterior_number, c.neighborhood, c.city,
                 c.state, c.postal_code, u.name, u.email
          FROM clients c JOIN users u ON u.id = c.user_id WHERE c.id = ?
        `).get(row.client_id)
      : null;
    const driver = row.driver_id
      ? this.db.prepare(`
          SELECT d.id, d.phone, u.name
          FROM drivers d JOIN users u ON u.id = d.user_id WHERE d.id = ?
        `).get(row.driver_id)
      : null;

    return {
      id: row.id,
      order_id: row.id,
      customerName: row.customer_name,
      customer_name: row.customer_name,
      customerEmail: row.customer_email,
      customer_email: row.customer_email,
      customer_id: row.client_id,
      clientId: row.client_id,
      driverId: row.driver_id,
      repartidor_id: row.driver_id,
      repartidor_nombre: driver?.name ?? null,
      deliveryAddress,
      direccionEntrega: deliveryAddressText,
      deliveryPhone: row.delivery_phone ?? client?.phone ?? null,
      telefonoContacto: row.delivery_phone ?? client?.phone ?? null,
      status: row.status,
      status_name: row.status,
      estado: row.status,
      subtotal: row.subtotal,
      iva: row.iva,
      total: row.total,
      items,
      version: row.version,
      createdAt: row.created_at,
      created_at: row.created_at,
      updatedAt: row.updated_at,
      updated_at: row.updated_at,
    };
  }

  create(order) {
    const create = this.db.transaction(() => {
      const createdAt = order.createdAt ?? new Date().toISOString();
      this.db.prepare(`
        INSERT INTO orders (
          id, customer_name, customer_email, status, subtotal, iva, total, items,
          client_id, driver_id, delivery_address, delivery_phone, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        order.id,
        order.customerName,
        order.customerEmail,
        order.status,
        Number(order.subtotal),
        Number(order.iva),
        Number(order.total),
        JSON.stringify(order.items ?? []),
        order.clientId ?? null,
        order.driverId ?? null,
        order.deliveryAddress ? JSON.stringify(order.deliveryAddress) : null,
        order.deliveryPhone ?? null,
        createdAt,
        order.updatedAt ?? null,
      );
      const insertItem = this.db.prepare(`
        INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of order.items ?? []) {
        insertItem.run(
          randomUUID(),
          order.id,
          item.productId ?? null,
          item.productName,
          item.quantity,
          item.unitPrice,
          item.lineTotal,
        );
      }
      this.db.prepare(`
        INSERT INTO order_status_history (id, order_id, event_type, previous_status, next_status, created_at)
        VALUES (?, ?, 'STATUS', NULL, ?, ?)
      `).run(randomUUID(), order.id, order.status, createdAt);
    });
    create();
    return this.getById(order.id);
  }

  updateStatus(id, expectedStatus, nextStatus, changedBy = null, note = null) {
    const update = this.db.transaction(() => {
      const now = new Date().toISOString();
      const result = this.db.prepare(
        'UPDATE orders SET status = ?, version = version + 1, updated_at = ? WHERE id = ? AND status = ?'
      ).run(nextStatus, now, id, expectedStatus);
      if (result.changes === 0) return null;
      this.db.prepare(`
        INSERT INTO order_status_history
          (id, order_id, event_type, previous_status, next_status, changed_by, note, created_at)
        VALUES (?, ?, 'STATUS', ?, ?, ?, ?, ?)
      `).run(randomUUID(), id, expectedStatus, nextStatus, changedBy, note, now);
      if (nextStatus === 'ENTREGADO' || nextStatus === 'CANCELADO') {
        this.db.prepare(`
          UPDATE drivers SET is_available = 1, updated_at = ?
          WHERE id = (SELECT driver_id FROM orders WHERE id = ?)
        `).run(now, id);
      }
      return this.getById(id);
    });
    return update();
  }

  assignDriver(id, driverId, changedBy) {
    const assign = this.db.transaction(() => {
      const current = this.getById(id);
      if (!current) return null;
      if (!['PAGADO', 'EN_PREPARACION'].includes(current.status)) return null;
      const driver = this.db.prepare(`
        SELECT d.is_available AS isAvailable, u.is_active AS isActive
        FROM drivers d JOIN users u ON u.id = d.user_id WHERE d.id = ?
      `).get(driverId);
      if (!driver || !driver.isActive || !driver.isAvailable) return null;

      const now = new Date().toISOString();
      const claimed = this.db.prepare(
        'UPDATE drivers SET is_available = 0, updated_at = ? WHERE id = ? AND is_available = 1'
      ).run(now, driverId);
      if (claimed.changes === 0) return null;
      if (current.driverId) {
        this.db.prepare(
          'UPDATE drivers SET is_available = 1, updated_at = ? WHERE id = ?'
        ).run(now, current.driverId);
      }

      const result = this.db.prepare(`
        UPDATE orders SET driver_id = ?, version = version + 1, updated_at = ?
        WHERE id = ? AND version = ?
      `).run(driverId, now, id, current.version);
      if (result.changes === 0) return null;
      this.db.prepare(`
        INSERT INTO order_status_history
          (id, order_id, event_type, previous_status, next_status, changed_by, note, created_at)
        VALUES (?, ?, 'ASSIGNMENT', ?, ?, ?, ?, ?)
      `).run(randomUUID(), id, current.status, current.status, changedBy, `Repartidor asignado: ${driverId}`, now);
      return this.getById(id);
    });
    return assign();
  }

  updateDetails(id, expectedVersion, details) {
    const result = this.db.prepare(`
      UPDATE orders
      SET delivery_address = ?, delivery_phone = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND version = ? AND status = ?
    `).run(
      details.deliveryAddress ? JSON.stringify(details.deliveryAddress) : null,
      details.deliveryPhone,
      new Date().toISOString(),
      id,
      expectedVersion,
      'CREADO',
    );
    return result.changes === 0 ? null : this.getById(id);
  }

  getHistory(id) {
    return this.db.prepare(`
      SELECT id, event_type AS eventType, previous_status AS previousStatus,
        next_status AS nextStatus, changed_by AS changedBy, note, created_at AS createdAt
      FROM order_status_history WHERE order_id = ? ORDER BY created_at, rowid
    `).all(id);
  }

  delete(id) {
    const remove = this.db.transaction(() => {
      const order = this.getById(id);
      if (!order) return false;
      if (order.status !== 'CREADO') {
        throw new DomainConflictError('Solo se pueden eliminar pedidos en estado CREADO.');
      }

      for (const item of order.items) {
        if (item.productId) {
          this.db.prepare(
            'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?'
          ).run(item.quantity, new Date().toISOString(), item.productId);
        }
      }
      return this.db.prepare('DELETE FROM orders WHERE id = ?').run(id).changes > 0;
    });
    return remove();
  }
}

export class SqliteTransactionManager {
  constructor(db) {
    this.db = db;
    this.queue = Promise.resolve();
  }

  withTransaction(callback) {
    let release;
    const previousTransaction = this.queue;
    this.queue = new Promise((resolve) => {
      release = resolve;
    });

    return previousTransaction.then(() => {
      try {
        return this.db.transaction(() => {
          const result = callback();
          if (result && typeof result.then === 'function') {
            throw new TypeError('La operación dentro de una transacción SQLite debe ser síncrona.');
          }
          return result;
        }).immediate();
      } finally {
        release();
      }
    });
  }
}
