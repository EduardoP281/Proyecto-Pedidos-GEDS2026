import { ValidationError } from './errors.js';

const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const POSTAL_CODE_PATTERN = /^\d{5}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const normalizeText = (value) => typeof value === 'string' ? value.trim() : '';

export function validateEmail(email) {
  const normalized = normalizeText(email).toLowerCase();
  if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    throw new ValidationError('El correo electrónico no tiene un formato válido.');
  }
  return normalized;
}

export function validatePhone(phone) {
  const normalized = normalizeText(phone);
  if (!PHONE_PATTERN.test(normalized)) {
    throw new ValidationError('El teléfono debe estar en formato internacional E.164, por ejemplo +525512345678.');
  }
  return normalized;
}

export function validateAddress(address) {
  const normalized = {
    street: normalizeText(address?.street ?? address?.calle),
    exteriorNumber: normalizeText(address?.exteriorNumber ?? address?.exterior_number ?? address?.numeroExterior),
    interiorNumber: normalizeText(address?.interiorNumber ?? address?.interior_number ?? address?.numeroInterior),
    neighborhood: normalizeText(address?.neighborhood ?? address?.colonia),
    city: normalizeText(address?.city ?? address?.ciudad),
    state: normalizeText(address?.state ?? address?.estado),
    postalCode: normalizeText(address?.postalCode ?? address?.postal_code ?? address?.codigoPostal),
  };
  const requiredFields = ['street', 'exteriorNumber', 'neighborhood', 'city', 'state'];
  if (requiredFields.some((field) => normalized[field].length < 2)) {
    throw new ValidationError('La dirección requiere calle, número exterior, colonia, ciudad y estado.');
  }
  if (!POSTAL_CODE_PATTERN.test(normalized.postalCode)) {
    throw new ValidationError('El código postal debe contener cinco dígitos.');
  }
  return normalized;
}
