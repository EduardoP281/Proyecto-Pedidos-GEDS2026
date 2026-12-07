import pool from '../../infrastructure/database/db.js';

export const getUsers = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.user_id, u.role_id, r.name AS role_name, u.full_name, u.username, u.email, u.phone, u.is_active,
              COUNT(o.order_id) AS ordersCount,
              COALESCE(SUM(CASE WHEN os.name <> 'CANCELADO' THEN o.total ELSE 0 END), 0) AS totalSpent
       FROM users u
       LEFT JOIN roles r ON r.role_id = u.role_id
       LEFT JOIN orders o ON o.customer_id = u.user_id
       LEFT JOIN order_status os ON os.status_id = o.status_id
       GROUP BY u.user_id, u.role_id, r.name, u.full_name, u.username, u.email, u.phone, u.is_active
       ORDER BY u.user_id DESC`
    );

    const users = rows.map((row) => ({
      ...row,
      ordersCount: Number(row.ordersCount || 0),
      totalSpent: Number(row.totalSpent || 0),
      is_active: Boolean(row.is_active),
    }));

    return res.status(200).json({ success: true, data: users });
  } catch (error) {
    return next(error);
  }
};
