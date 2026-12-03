import { createHmac, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { config } from '../config/environment.js';

const scrypt = promisify(nodeScrypt);
const PASSWORD_HASH_BYTES = 64;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, PASSWORD_HASH_BYTES);
  return `${salt.toString('base64url')}:${derivedKey.toString('base64url')}`;
}

export async function verifyPassword(password, encodedHash) {
  const [encodedSalt, encodedKey, ...extraParts] = String(encodedHash ?? '').split(':');
  if (!encodedSalt || !encodedKey || extraParts.length > 0) {
    return false;
  }

  try {
    const salt = Buffer.from(encodedSalt, 'base64url');
    const expectedKey = Buffer.from(encodedKey, 'base64url');
    if (salt.length !== 16 || expectedKey.length !== PASSWORD_HASH_BYTES) {
      return false;
    }

    const actualKey = await scrypt(password, salt, PASSWORD_HASH_BYTES);
    return timingSafeEqual(expectedKey, actualKey);
  } catch {
    return false;
  }
}

export function createAccessToken(user, lifetimeSeconds = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    sub: user.id,
    role: user.role,
    iat: now,
    exp: now + lifetimeSeconds,
  });
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac('sha256', config.jwtSecret).update(unsignedToken).digest('base64url');
  return `${unsignedToken}.${signature}`;
}

export function verifyAccessToken(token) {
  const [encodedHeader, encodedPayload, signature, ...extraParts] = String(token ?? '').split('.');
  if (!encodedHeader || !encodedPayload || !signature || extraParts.length > 0) {
    return null;
  }

  try {
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || typeof payload.sub !== 'string' || typeof payload.role !== 'string') {
      return null;
    }

    const expected = createHmac('sha256', config.jwtSecret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= now
      || typeof payload.iat !== 'number' || payload.iat > now + 60) {
      return null;
    }

    return { id: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
