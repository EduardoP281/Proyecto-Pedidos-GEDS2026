const TEST_TOKENS = new Set([
  'test',
  'testing',
  'tester',
  'prueba',
  'pruebas',
  'asdf',
  'asdfg',
  'asdfgh',
  'qwerty',
  'qwert',
  'zxcv',
  'zxcvbn',
  'demo',
  'fake',
  'falso',
  'falsa',
  'dummy',
  'sample',
  'lorem',
  'ipsum',
  'foo',
  'bar',
  'baz',
  'xxx',
  'xxxx',
  'null',
  'undefined',
  'nan',
  'ninguno',
  'ninguna',
  'ejemplo',
  'abc',
  'abcd',
  'abcde',
  'usuario',
  'user',
  'nombre',
  'direccion',
  'telefono',
]);

const TEST_PHRASES = [
  'sin nombre',
  'sin direccion',
  'sin telefono',
  'calle falsa',
  'avenida falsa',
  'no aplica',
  'n/a',
  'datos de prueba',
  'usuario prueba',
  'direccion prueba',
  'cliente prueba',
  'test user',
  'john doe',
  'jane doe',
  'juan perez',
  'fulano de tal',
];

const BLOCKED_EMAIL_DOMAINS = new Set([
  'test.com',
  'test.local',
  'test.org',
  'prueba.com',
  'prueba.local',
  'ejemplo.com',
  'ejemplo.es',
  'example.com',
  'example.org',
  'example.net',
  'fake.com',
  'demo.com',
  'mailinator.com',
  'yopmail.com',
  'tempmail.com',
  '10minutemail.com',
  'minierp.local',
]);

const BLOCKED_EMAIL_LOCALS = new Set([
  'test',
  'testing',
  'prueba',
  'pruebas',
  'demo',
  'fake',
  'dummy',
  'asdf',
  'qwerty',
  'ejemplo',
  'xxx',
  'usuario',
  'user',
  'abc',
  '123',
  '1234',
  '12345',
  '123456',
]);

const BLOCKED_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyui',
  'asdf1234',
  'prueba123',
  'pruebas123',
  'test1234',
  'testing123',
  'admin123',
  '00000000',
  '11111111',
  'abcdefgh',
]);

const normalizeText = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const hasRepeatedChars = (value, minRepeat = 4) => {
  const regex = new RegExp(`(.)\\1{${minRepeat - 1},}`, 'i');
  return regex.test(String(value || '').replace(/\s+/g, ''));
};

export const containsTestString = (value) => {
  const normalized = normalizeText(value);
  if (!normalized) return false;

  if (hasRepeatedChars(normalized, 4)) return true;

  for (const phrase of TEST_PHRASES) {
    if (normalized === phrase || normalized.includes(phrase)) {
      return true;
    }
  }

  const tokens = normalized.split(/[\s,.;:/\\\-_()+]+/).filter(Boolean);
  if (tokens.length === 0) return false;

  return tokens.some((token) => TEST_TOKENS.has(token));
};

export const validateFullName = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return 'El nombre completo es obligatorio.';
  if (trimmed.length < 5) return 'Ingresa tu nombre y apellido completos (mínimo 5 caracteres).';
  if (trimmed.length > 150) return 'El nombre no puede superar los 150 caracteres.';
  if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ'\-\s]+$/.test(trimmed)) {
    return 'El nombre solo debe contener letras y espacios reales (sin números ni símbolos).';
  }
  const words = trimmed.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length < 2) {
    return 'Ingresa al menos un nombre y un apellido reales.';
  }
  if (containsTestString(trimmed)) {
    return 'No se permiten nombres ficticios ni cadenas de prueba.';
  }
  return '';
};

export const validateAddress = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return 'La dirección física de entrega es obligatoria.';
  if (trimmed.length < 10) {
    return 'Ingresa una dirección física detallada (mínimo 10 caracteres).';
  }
  if (trimmed.length > 255) return 'La dirección no puede superar los 255 caracteres.';
  if (!/[a-zA-ZáéíóúÁÉÍÓÚñÑ]{3,}/.test(trimmed)) {
    return 'La dirección debe incluir palabras descriptivas reales.';
  }
  const words = trimmed.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length < 2) {
    return 'Especifica al menos dos datos de ubicación (ej. colonia y calle).';
  }
  if (containsTestString(trimmed)) {
    return 'La dirección contiene palabras de prueba o inválidas. Ingresa una dirección real.';
  }
  return '';
};

export const validateLocationText = (value, label = 'Este campo', required = true) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return required ? `${label} es obligatorio.` : '';
  }
  if (trimmed.length < 3) return `${label} debe tener al menos 3 caracteres.`;
  if (containsTestString(trimmed)) {
    return `${label} no puede contener cadenas de prueba.`;
  }
  return '';
};

export const validatePhone = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return 'El número de teléfono es obligatorio.';
  if (!/^[+\d\s()-]{8,20}$/.test(trimmed)) {
    return 'Formato de teléfono inválido. Usa entre 8 y 15 dígitos.';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) {
    return 'El teléfono debe tener entre 8 y 15 dígitos reales.';
  }
  if (/^(\d)\1+$/.test(digits)) {
    return 'No se permiten teléfonos con dígitos repetidos (ej. 00000000 o 11111111).';
  }
  const sequences = ['0123456789', '1234567890', '9876543210', '0987654321'];
  if (sequences.some((seq) => seq.includes(digits) || digits.includes(seq.slice(0, 6)))) {
    return 'No se permiten números telefónicos secuenciales de prueba.';
  }
  if (/^(0000|1111|5555|9999|70000000|77777777|22222222)/.test(digits)) {
    return 'Ingresa un número de teléfono real de contacto.';
  }
  return '';
};

export const validateEmail = (value, { strict = true } = {}) => {
  const trimmed = String(value || '').trim().toLowerCase();
  if (!trimmed) return 'El correo electrónico es obligatorio.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
    return 'Ingresa un correo electrónico válido.';
  }
  const [localPart, domain] = trimmed.split('@');
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return 'No se permiten dominios de correo de prueba o temporales.';
  }
  if (strict && (BLOCKED_EMAIL_LOCALS.has(localPart) || hasRepeatedChars(localPart, 4))) {
    return 'Ingresa un correo electrónico real (no cadenas de prueba).';
  }
  if (!strict && BLOCKED_EMAIL_LOCALS.has(localPart) && BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return 'Ingresa un correo electrónico real (no cadenas de prueba).';
  }
  return '';
};

export const validatePassword = (value, { isLogin = false } = {}) => {
  const raw = String(value || '');
  if (!raw) return 'La contraseña es obligatoria.';
  if (isLogin) {
    if (raw.length < 4) return 'Ingresa tu contraseña completa.';
    return '';
  }
  if (raw.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (!/[a-zA-Z]/.test(raw) || !/\d/.test(raw)) {
    return 'La contraseña debe incluir al menos una letra y un número.';
  }
  if (BLOCKED_PASSWORDS.has(raw.toLowerCase()) || hasRepeatedChars(raw, 5)) {
    return 'No se permiten contraseñas de prueba o demasiado simples.';
  }
  return '';
};

export const validateOptionalNotes = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (trimmed.length > 500) return 'Las notas no pueden superar los 500 caracteres.';
  if (containsTestString(trimmed)) {
    return 'Las indicaciones adicionales no deben contener cadenas de prueba.';
  }
  return '';
};

export const validateCatalogText = (value, label = 'El campo', minLength = 2) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return `${label} es obligatorio.`;
  if (trimmed.length < minLength) return `${label} debe tener al menos ${minLength} caracteres.`;
  if (containsTestString(trimmed)) {
    return `${label} no puede contener cadenas de prueba o ficticias.`;
  }
  return '';
};
