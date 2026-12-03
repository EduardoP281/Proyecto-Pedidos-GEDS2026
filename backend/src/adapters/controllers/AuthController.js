import { registerUserUseCase } from '../../application/usecases/RegisterUser.js';
import { loginUserUseCase } from '../../application/usecases/LoginUser.js';
import pool from '../../infrastructure/database/db.js';
import {
  validateAddress,
  validateFullName,
  validatePhone,
} from '../../utils/validators.js';

export const register = async (req, res, next) => {
  try {
    const body = req.body || {};
    const full_name = String(
      body.full_name || body.fullName || body.nombre || body.name || ''
    ).trim();

    const normalizedPayload = {
      ...body,
      full_name,
      name: full_name,
      address_line:
        body.address_line ||
        body.direccionEntrega ||
        (typeof body.address === 'string'
          ? body.address
          : [
              body.address?.street,
              body.address?.exteriorNumber ? `#${body.address.exteriorNumber}` : '',
              body.address?.neighborhood,
            ]
              .filter(Boolean)
              .join(', ')),
      city: body.city || body.address?.city || '',
      department: body.department || body.address?.state || '',
      postal_code: body.postal_code || body.address?.postalCode || '',
      reference_point: body.reference_point || body.address?.reference_point || '',
    };

    const result = await registerUserUseCase(normalizedPayload);
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const result = await loginUserUseCase(req.body);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
};

export const getProfile = async (req, res, next) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) {
      return res.status(401).json({ success: false, error: { message: 'Usuario no autenticado' } });
    }

    const [users] = await pool.query(
      `SELECT u.user_id, u.role_id, r.name AS role_name, u.full_name, u.username, u.email, u.phone, u.is_active, u.created_at
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.role_id
       WHERE u.user_id = ?
       LIMIT 1`,
      [userId]
    );

    if (!users.length) {
      return res.status(404).json({ success: false, error: { message: 'Usuario no encontrado' } });
    }

    const [addresses] = await pool.query(
      `SELECT address_id, address_line, city, department, reference_point, postal_code, is_default
       FROM customer_addresses
       WHERE user_id = ?
       ORDER BY is_default DESC, address_id DESC`,
      [userId]
    );

    const user = users[0];
    const defaultAddress = addresses[0] || null;

    return res.status(200).json({
      success: true,
      data: {
        ...user,
        address: defaultAddress?.address_line || null,
        default_address: defaultAddress,
        addresses,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) {
      return res.status(401).json({ success: false, error: { message: 'Usuario no autenticado' } });
    }

    const full_name = String(req.body?.full_name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const address_line = String(req.body?.address_line || req.body?.address || '').trim();
    const city = String(req.body?.city || 'San Salvador').trim();
    const department = String(req.body?.department || 'San Salvador').trim();
    const reference_point = String(req.body?.reference_point || '').trim();

    const nameErr = validateFullName(full_name);
    if (nameErr) {
      const err = new Error(nameErr);
      err.statusCode = 400;
      err.isDomain = true;
      throw err;
    }

    const phoneErr = validatePhone(phone);
    if (phoneErr) {
      const err = new Error(phoneErr);
      err.statusCode = 400;
      err.isDomain = true;
      throw err;
    }

    const addressErr = validateAddress(address_line);
    if (addressErr) {
      const err = new Error(addressErr);
      err.statusCode = 400;
      err.isDomain = true;
      throw err;
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.execute(
        'UPDATE users SET full_name = ?, phone = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?',
        [full_name, phone, userId]
      );

      const [existingAddr] = await connection.execute(
        'SELECT address_id FROM customer_addresses WHERE user_id = ? AND is_default = 1 LIMIT 1',
        [userId]
      );

      let addressId;
      if (existingAddr.length) {
        addressId = existingAddr[0].address_id;
        await connection.execute(
          `UPDATE customer_addresses
           SET address_line = ?, city = ?, department = ?, reference_point = ?, updated_at = CURRENT_TIMESTAMP
           WHERE address_id = ?`,
          [address_line, city || 'San Salvador', department || 'San Salvador', reference_point || null, addressId]
        );
      } else {
        const [ins] = await connection.execute(
          `INSERT INTO customer_addresses (user_id, address_line, city, department, reference_point, is_default)
           VALUES (?, ?, ?, ?, ?, 1)`,
          [userId, address_line, city || 'San Salvador', department || 'San Salvador', reference_point || null]
        );
        addressId = ins.insertId;
      }

      await connection.commit();

      return res.status(200).json({
        success: true,
        data: {
          user_id: userId,
          full_name,
          phone,
          address: address_line,
          default_address: {
            address_id: addressId,
            address_line,
            city: city || 'San Salvador',
            department: department || 'San Salvador',
            reference_point: reference_point || null,
            is_default: true,
          },
        },
      });
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  } catch (error) {
    return next(error);
  }
};