import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '../../infrastructure/database/db.js';

export const loginUserUseCase = async (userData) => {
  const email = String(userData?.email || '').trim().toLowerCase();
  const password = String(userData?.password || '');

  const [users] = await pool.query(
    `SELECT u.*, r.name as role_name
     FROM users u
     LEFT JOIN roles r ON u.role_id = r.role_id
     WHERE u.email = ?`,
    [email]
  );

  if (users.length === 0) {
    throw new Error('Credenciales incorrectas');
  }

  const user = users[0];

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    throw new Error('Credenciales incorrectas');
  }

  const secret = process.env.JWT_SECRET || 'clave_secreta_provisional_123';
  const userId = user.user_id || user.id;

  const [addresses] = await pool.query(
    `SELECT address_id, address_line, city, department, reference_point, is_default
     FROM customer_addresses
     WHERE user_id = ?
     ORDER BY is_default DESC, address_id DESC
     LIMIT 1`,
    [userId]
  );

  const defaultAddress = addresses?.[0] || null;

  const token = jwt.sign(
    {
      user_id: userId,
      full_name: user.full_name,
      email: user.email,
      role_id: user.role_id,
      role_name: user.role_name,
    },
    secret,
    { expiresIn: '24h' }
  );

  return {
    token,
    user: {
      user_id: userId,
      full_name: user.full_name,
      email: user.email,
      username: user.username,
      phone: user.phone,
      role_id: user.role_id,
      role_name: user.role_name || null,
      address: defaultAddress?.address_line || null,
      default_address: defaultAddress,
    },
  };
};
