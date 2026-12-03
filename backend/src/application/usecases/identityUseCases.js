import { randomUUID } from 'node:crypto';
import { USER_ROLE } from '../../domain/roles.js';
import {
  AuthenticationError,
  DomainConflictError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { createAccessToken, hashPassword, verifyPassword } from '../../utils/credentials.js';
import { validateAddress, validateEmail, validatePhone } from '../../utils/identityValidation.js';

const MIN_PASSWORD_LENGTH = 10;

const normalizeText = (value) => typeof value === 'string' ? value.trim() : '';

function validateCredentials(payload, { requirePassword = true } = {}) {
  const name = normalizeText(payload?.name ?? payload?.nombre);
  const email = validateEmail(payload?.email ?? payload?.correo);
  const password = payload?.password ?? payload?.contrasena;
  if (name.length < 2 || name.length > 120) {
    throw new ValidationError('El nombre debe tener entre 2 y 120 caracteres.');
  }
  if (requirePassword && (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > 128)) {
    throw new ValidationError(`La contraseña debe tener entre ${MIN_PASSWORD_LENGTH} y 128 caracteres.`);
  }
  return { name, email, password };
}

async function ensureEmailAvailable(identityRepository, email) {
  if (await identityRepository.getUserByEmail(email)) {
    throw new DomainConflictError('Ya existe una cuenta con ese correo electrónico.');
  }
}

export async function registerClient(identityRepository, payload) {
  const credentials = validateCredentials(payload);
  const phone = validatePhone(payload.phone ?? payload.telefono);
  const address = validateAddress(payload.address ?? payload.direccion);
  await ensureEmailAvailable(identityRepository, credentials.email);

  const createdAt = new Date().toISOString();
  const client = await identityRepository.createClient({
    user: {
      id: randomUUID(),
      ...credentials,
      passwordHash: await hashPassword(credentials.password),
      createdAt,
    },
    client: { id: randomUUID(), phone, address },
  });
  return client;
}

export async function login(identityRepository, payload) {
  const email = validateEmail(payload?.email ?? payload?.correo);
  const password = payload?.password ?? payload?.contrasena;
  if (typeof password !== 'string' || password.length === 0) {
    throw new ValidationError('Debe proporcionar un correo y una contraseña válidos.');
  }

  const user = await identityRepository.getUserByEmail(email);
  if (!user || !user.isActive || !(await verifyPassword(password, user.passwordHash))) {
    throw new AuthenticationError('Correo o contraseña incorrectos.');
  }

  const profile = user.role === USER_ROLE.CLIENT
    ? await identityRepository.getClientByUserId?.(user.id)
    : user.role === USER_ROLE.DRIVER
      ? await identityRepository.getDriverByUserId(user.id)
      : null;
  return {
    token: createAccessToken(user),
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    profile,
  };
}

export async function createManagedIdentity(identityRepository, payload, role) {
  if (![USER_ROLE.ADMIN, USER_ROLE.DRIVER, USER_ROLE.CLIENT].includes(role)) {
    throw new ValidationError('El rol solicitado no es válido.');
  }
  const credentials = validateCredentials(payload);
  const phone = role === USER_ROLE.ADMIN ? null : validatePhone(payload.phone ?? payload.telefono);
  await ensureEmailAvailable(identityRepository, credentials.email);

  const createdAt = new Date().toISOString();
  const user = {
    id: randomUUID(),
    ...credentials,
    passwordHash: await hashPassword(credentials.password),
    createdAt,
  };

  if (role === USER_ROLE.CLIENT) {
    return identityRepository.createClient({
      user,
      client: { id: randomUUID(), phone, address: validateAddress(payload.address ?? payload.direccion) },
    });
  }
  if (role === USER_ROLE.DRIVER) {
    const isAvailable = payload.isAvailable ?? true;
    if (typeof isAvailable !== 'boolean') {
      throw new ValidationError('El campo isAvailable debe ser booleano.');
    }
    return identityRepository.createDriver({
      user,
      driver: { id: randomUUID(), phone, isAvailable },
    });
  }
  return identityRepository.createAdministrator({
    user,
    administrator: { id: randomUUID() },
  });
}

function normalizeActive(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw new ValidationError('El campo isActive debe ser booleano.');
  }
  return value;
}

export async function updateClient(identityRepository, id, payload) {
  const existing = await identityRepository.getClientById(id);
  if (!existing) throw new NotFoundError('Cliente no encontrado.');
  const credentials = validateCredentials({
    name: payload.name ?? existing.name,
    email: payload.email ?? existing.email,
  }, { requirePassword: false });
  const phone = validatePhone(payload.phone ?? existing.phone);
  const address = validateAddress({ ...existing.address, ...(payload.address ?? {}) });
  if (credentials.email !== existing.email) {
    await ensureEmailAvailable(identityRepository, credentials.email);
  }

  return identityRepository.updateClient(id, {
    user: {
      ...credentials,
      isActive: normalizeActive(payload.isActive, existing.isActive),
      updatedAt: new Date().toISOString(),
    },
    client: { phone, address },
  });
}

export async function updateDriver(identityRepository, id, payload) {
  const existing = await identityRepository.getDriverById(id);
  if (!existing) throw new NotFoundError('Repartidor no encontrado.');
  const credentials = validateCredentials({
    name: payload.name ?? existing.name,
    email: payload.email ?? existing.email,
  }, { requirePassword: false });
  const phone = validatePhone(payload.phone ?? existing.phone);
  if (credentials.email !== existing.email) {
    await ensureEmailAvailable(identityRepository, credentials.email);
  }
  const isAvailable = payload.isAvailable ?? existing.isAvailable;
  if (typeof isAvailable !== 'boolean') {
    throw new ValidationError('El campo isAvailable debe ser booleano.');
  }
  const isActive = normalizeActive(payload.isActive, existing.isActive);
  if (!isActive && identityRepository.hasActiveAssignments(id)) {
    throw new DomainConflictError('No se puede desactivar un repartidor con pedidos activos asignados.');
  }
  return identityRepository.updateDriver(id, {
    user: {
      ...credentials,
      isActive,
      updatedAt: new Date().toISOString(),
    },
    driver: { phone, isAvailable },
  });
}

export async function deleteIdentity(identityRepository, role, id) {
  const remove = role === USER_ROLE.CLIENT
    ? identityRepository.deleteClient(id)
    : role === USER_ROLE.DRIVER
      ? identityRepository.deleteDriver(id)
      : identityRepository.deleteAdministrator(id);
  if (!remove) {
    throw new NotFoundError(role === USER_ROLE.CLIENT ? 'Cliente no encontrado.' : 'Registro no encontrado.');
  }
}
