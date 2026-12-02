import bcrypt from 'bcryptjs';
import pool from '../../infrastructure/database/db.js';

const ALLOWED_PUBLIC_ROLES = {
    1: { name: 'cliente', description: 'Rol por defecto de cliente' },
    3: { name: 'repartidor', description: 'Repartidor / Moto de entregas' },
};

export const registerUserUseCase = async (userData) => {
    const { full_name, username, email, password, phone } = userData;

    const requestedRoleId = userData.role_id !== undefined && userData.role_id !== null
        ? Number(userData.role_id)
        : 1;

    if (!ALLOWED_PUBLIC_ROLES[requestedRoleId]) {
        const err = new Error('Rol no permitido para registro público. Solo se permite cliente (1) o repartidor (3).');
        err.statusCode = 400;
        err.isDomain = true;
        throw err;
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    let role_id = requestedRoleId;
    const [existingRoles] = await pool.query('SELECT role_id FROM roles WHERE role_id = ? LIMIT 1', [requestedRoleId]);

    if (!existingRoles || existingRoles.length === 0) {
        const roleMeta = ALLOWED_PUBLIC_ROLES[requestedRoleId];
        await pool.query(
            'INSERT INTO roles (role_id, name, description) VALUES (?, ?, ?)',
            [requestedRoleId, roleMeta.name, roleMeta.description]
        );
    }

    const query = `
        INSERT INTO users (role_id, full_name, username, email, password_hash, phone) 
        VALUES (?, ?, ?, ?, ?, ?)
    `;

    const [result] = await pool.execute(query, [role_id, full_name, username, email, password_hash, phone]);

    return {
        user_id: result.insertId,
        role_id,
        full_name,
        email,
        message: "Usuario registrado correctamente"
    };
};
