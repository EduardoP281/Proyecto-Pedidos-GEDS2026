import { AuthenticationError, AuthorizationError } from '../../utils/errors.js';
import { verifyAccessToken } from '../../utils/credentials.js';

export function optionalAuthentication(identityRepository) {
  return (req, _res, next) => {
    const authorization = req.get('Authorization');
    if (!authorization) {
      next();
      return;
    }

    const match = /^Bearer ([^\s]+)$/i.exec(authorization);
    const claims = match ? verifyAccessToken(match[1]) : null;
    const user = claims ? identityRepository.getUserById(claims.id) : null;
    if (!user || !user.isActive || user.role !== claims.role) {
      next(new AuthenticationError('El token de acceso es inválido o expiró.'));
      return;
    }

    req.user = { id: user.id, role: user.role };
    next();
  };
}

export function requireAuthentication(identityRepository) {
  const optional = optionalAuthentication(identityRepository);
  return (req, res, next) => {
    optional(req, res, (error) => {
      if (error) {
        next(error);
        return;
      }
      if (!req.user) {
        next(new AuthenticationError());
        return;
      }
      next();
    });
  };
}

export function requireRoles(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      next(new AuthorizationError());
      return;
    }
    next();
  };
}

export function requireOwnerOrAdmin(paramName, identityField = 'userId') {
  return (req, _res, next) => {
    if (req.user?.role === 'ADMIN' || req[identityField]?.[paramName] === req.user?.id) {
      next();
      return;
    }
    next(new AuthorizationError());
  };
}
