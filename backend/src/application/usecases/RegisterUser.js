import bcrypt from 'bcryptjs';
import pool from '../../infrastructure/database/db.js';
import {
  validateAddress,
  validateEmail,
  validateFullName,
  validatePassword,
  validatePhone,
} from '../../utils/validators.js';

const ALLOWED_PUBLIC_ROLES = {
  1: { name: 'cliente', description: 'Rol por defecto de cliente' },
  3: { name: 'repartidor', description: 'Repartidor / Moto de entregas' },
};

const createDomainError = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.isDomain = true;
  return err;
};

const resolveAddressLine = (userData) => {
  if (typeof userData.address_line === 'string' && userData.address_line.trim()) {
    return userData.address_line.trim();
  }
  if (typeof userData.direccion === 'string' && userData.direccion.trim()) {
    return userData.direccion.trim();
  }
  if (typeof userData.address === 'string' && userData.address.trim()) {
    return userData.address.trim();
  }
  if (userData.address && typeof userData.address === 'object') {
    return [
      userData.address.street,
      userData.address.exteriorNumber ? `#${userData.address.exteriorNumber}` : '',
      userData.address.neighborhood,
    ]
      .filter(Boolean)
      .join(', ')
      .trim();
  }
  return '';
};

export const registerUserUseCase = async (userData) => {
  const full_name = String(userData.full_name || userData.name || '').trim();
  const email = String(userData.email || '').trim().toLowerCase();
  const username = String(userData.username || email).trim().toLowerCase();
  const phone = String(userData.phone || '').trim();
  const password = String(userData.password || '');

  const address_line = resolveAddressLine(userData);
  const city = String(
    userData.city || userData.ciudad || userData.address?.city || 'San Miguel'
  ).trim();
  const department = String(
    userData.department || userData.departamento || userData.address?.state || 'San Miguel'
  ).trim();
  const postal_code = String(
    userData.postal_code || userData.address?.postalCode || ''
  ).trim();
  const reference_point = String(
    userData.reference_point || userData.referencia || userData.address?.reference_point || ''
  ).trim();

  const requestedRoleId =
    userData.role_id !== undefined && userData.role_id !== null ? Number(userData.role_id) : 1;

  if (!ALLOWED_PUBLIC_ROLES[requestedRoleId]) {
    throw createDomainError(
      'Rol no permitido para registro público. Solo se permite cliente (1) o repartidor (3).',
      400
    );
  }

  const nameError = validateFullName(full_name);
  if (nameError) throw createDomainError(nameError, 400);

  const emailError = validateEmail(email);
  if (emailError) throw createDomainError(emailError, 400);

  const phoneError = validatePhone(phone);
  if (phoneError) throw createDomainError(phoneError, 400);

  if (requestedRoleId === 1 || address_line) {
    const addressError = validateAddress(address_line);
    if (addressError) throw createDomainError(addressError, 400);
  }

  const passwordError = validatePassword(password);
  if (passwordError) throw createDomainError(passwordError, 400);

  const salt = await bcrypt.genSalt(10);
  const password_hash = await bcrypt.hash(password, salt);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existingRoles] = await connection.query(
      'SELECT role_id FROM roles WHERE role_id = ? LIMIT 1',
      [requestedRoleId]
    );

    if (!existingRoles || existingRoles.length === 0) {
      const roleMeta = ALLOWED_PUBLIC_ROLES[requestedRoleId];
      await connection.query(
        'INSERT INTO roles (role_id, name, description) VALUES (?, ?, ?)',
        [requestedRoleId, roleMeta.name, roleMeta.description]
      );
    }

    const [result] = await connection.execute(
      `INSERT INTO users (role_id, full_name, username, email, password_hash, phone)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [requestedRoleId, full_name, username, email, password_hash, phone]
    );

    const userId = result.insertId;
    let savedAddress = null;

    if (address_line) {
      const [addrResult] = await connection.execute(
        `INSERT INTO customer_addresses (user_id, address_line, city, department, postal_code, reference_point, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          address_line,
          city || 'San Miguel',
          department || 'San Miguel',
          postal_code || null,
          reference_point || null,
          1,
        ]
      );

      savedAddress = {
        address_id: addrResult.insertId,
        address_line,
        city: city || 'San Miguel',
        department: department || 'San Miguel',
        postal_code: postal_code || null,
        reference_point: reference_point || null,
        is_default: true,
      };
    }

    await connection.commit();

    return {
      user_id: userId,
      role_id: requestedRoleId,
      full_name,
      email,
      phone,
      address: savedAddress,
      message: 'Usuario registrado correctamente',
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};