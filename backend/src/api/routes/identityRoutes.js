import { Router } from 'express';
import { USER_ROLE } from '../../domain/roles.js';
import {
  createManagedIdentity,
  deleteIdentity,
  login,
  registerClient,
  updateClient,
  updateDriver,
} from '../../application/usecases/identityUseCases.js';
import { requireAuthentication, requireRoles } from '../middleware/authentication.js';
import { AuthenticationError, AuthorizationError, DomainConflictError, NotFoundError } from '../../utils/errors.js';

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res)).catch(next);
};

export function buildIdentityRoutes({ identityRepository, orderRepository }) {
  const router = Router();
  const authenticate = requireAuthentication(identityRepository);
  const adminsOnly = [authenticate, requireRoles(USER_ROLE.ADMIN)];

  router.post('/auth/register', asyncRoute(async (req, res) => {
    const client = await registerClient(identityRepository, req.body);
    res.status(201).json({ success: true, data: client });
  }));
  router.post('/auth/login', asyncRoute(async (req, res) => {
    const session = await login(identityRepository, req.body);
    res.json({ success: true, data: session });
  }));
  router.get('/auth/me', authenticate, (req, res, next) => {
    const user = identityRepository.getUserById(req.user.id);
    if (!user) {
      next(new AuthenticationError('La cuenta ya no está disponible.'));
      return;
    }

    const profile = user.role === USER_ROLE.CLIENT
      ? identityRepository.getClientByUserId(user.id)
      : user.role === USER_ROLE.DRIVER
        ? identityRepository.getDriverByUserId(user.id)
        : null;
    res.json({ success: true, data: { ...user, profile } });
  });

  router.get('/users', ...adminsOnly, (_req, res) => {
    const clients = identityRepository.listClients().map((client) => ({
      ...client,
      user_id: client.userId,
      role_id: 1,
      role_name: 'cliente',
      full_name: client.name,
    }));
    const drivers = identityRepository.listDrivers().map((driver) => ({
      ...driver,
      user_id: driver.userId,
      role_id: 3,
      role_name: 'repartidor',
      full_name: driver.name,
    }));
    const administrators = identityRepository.listAdministrators().map((administrator) => ({
      ...administrator,
      user_id: administrator.userId ?? administrator.id,
      role_id: 2,
      role_name: 'administrador',
      full_name: administrator.name,
    }));
    res.json({ success: true, data: [...clients, ...drivers, ...administrators] });
  });

  router.post('/clients/register', asyncRoute(async (req, res) => {
    const client = await registerClient(identityRepository, req.body);
    res.status(201).json({ success: true, data: client });
  }));
  router.post('/clients', ...adminsOnly, asyncRoute(async (req, res) => {
    const client = await createManagedIdentity(identityRepository, req.body, USER_ROLE.CLIENT);
    res.status(201).json({ success: true, data: client });
  }));
  router.get('/clients', ...adminsOnly, (_req, res) => {
    res.json({ success: true, data: identityRepository.listClients() });
  });
  router.get('/clients/:id', authenticate, (req, res, next) => {
    const client = identityRepository.getClientById(req.params.id);
    if (!client) {
      next(new NotFoundError('Cliente no encontrado.'));
      return;
    }
    if (req.user.role !== USER_ROLE.ADMIN && client.userId !== req.user.id) {
      next(new AuthorizationError());
      return;
    }
    res.json({ success: true, data: client });
  });
  router.put('/clients/:id', authenticate, asyncRoute(async (req, res, next) => {
    const current = identityRepository.getClientById(req.params.id);
    if (!current) throw new NotFoundError('Cliente no encontrado.');
    if (req.user.role !== USER_ROLE.ADMIN && current.userId !== req.user.id) {
      throw new AuthorizationError();
    }
    const payload = req.user.role === USER_ROLE.ADMIN
      ? req.body ?? {}
      : {
        name: req.body?.name,
        email: req.body?.email,
        phone: req.body?.phone,
        address: req.body?.address,
      };
    const client = await updateClient(identityRepository, req.params.id, payload);
    res.json({ success: true, data: client });
  }));
  router.patch('/clients/:id', authenticate, asyncRoute(async (req, res, next) => {
    const current = identityRepository.getClientById(req.params.id);
    if (!current) throw new NotFoundError('Cliente no encontrado.');
    if (req.user.role !== USER_ROLE.ADMIN && current.userId !== req.user.id) {
      throw new AuthorizationError();
    }
    const payload = req.user.role === USER_ROLE.ADMIN
      ? req.body ?? {}
      : {
        name: req.body?.name,
        email: req.body?.email,
        phone: req.body?.phone,
        address: req.body?.address,
      };
    const client = await updateClient(identityRepository, req.params.id, payload);
    res.json({ success: true, data: client });
  }));
  router.delete('/clients/:id', ...adminsOnly, asyncRoute(async (req, res) => {
    await deleteIdentity(identityRepository, USER_ROLE.CLIENT, req.params.id);
    res.status(204).send();
  }));

  router.post('/drivers', ...adminsOnly, asyncRoute(async (req, res) => {
    const driver = await createManagedIdentity(identityRepository, req.body, USER_ROLE.DRIVER);
    res.status(201).json({ success: true, data: driver });
  }));
  router.get('/drivers', ...adminsOnly, (_req, res) => {
    res.json({ success: true, data: identityRepository.listDrivers() });
  });
  router.get('/drivers/:id', authenticate, (req, res, next) => {
    const driver = identityRepository.getDriverById(req.params.id);
    if (!driver) {
      next(new NotFoundError('Repartidor no encontrado.'));
      return;
    }
    if (req.user.role !== USER_ROLE.ADMIN && driver.userId !== req.user.id) {
      next(new AuthorizationError());
      return;
    }
    res.json({ success: true, data: driver });
  });
  router.put('/drivers/:id', ...adminsOnly, asyncRoute(async (req, res) => {
    const driver = await updateDriver(identityRepository, req.params.id, req.body);
    res.json({ success: true, data: driver });
  }));
  router.patch('/drivers/:id', authenticate, asyncRoute(async (req, res) => {
    const current = identityRepository.getDriverById(req.params.id);
    if (!current) throw new NotFoundError('Repartidor no encontrado.');
    if (req.user.role !== USER_ROLE.ADMIN && current.userId !== req.user.id) {
      throw new AuthorizationError();
    }
    const payload = req.user.role === USER_ROLE.ADMIN
      ? req.body ?? {}
      : { phone: req.body?.phone };
    const driver = await updateDriver(identityRepository, req.params.id, payload);
    res.json({ success: true, data: driver });
  }));
  router.delete('/drivers/:id', ...adminsOnly, asyncRoute(async (req, res) => {
    await deleteIdentity(identityRepository, USER_ROLE.DRIVER, req.params.id);
    res.status(204).send();
  }));

  router.post('/admins', ...adminsOnly, asyncRoute(async (req, res) => {
    const administrator = await createManagedIdentity(identityRepository, req.body, USER_ROLE.ADMIN);
    res.status(201).json({ success: true, data: administrator });
  }));
  router.get('/admins', ...adminsOnly, (_req, res) => {
    res.json({ success: true, data: identityRepository.listAdministrators() });
  });
  router.delete('/admins/:id', ...adminsOnly, asyncRoute(async (req, res) => {
    const administrators = identityRepository.listAdministrators();
    if (!administrators.some((administrator) => administrator.id === req.params.id)) {
      throw new NotFoundError('Administrador no encontrado.');
    }
    if (administrators.length <= 1) {
      throw new DomainConflictError('No se puede eliminar al último administrador.');
    }
    const target = identityRepository.getUserById(req.params.id);
    if (target?.id === req.user.id) {
      throw new DomainConflictError('No se puede eliminar la sesión del administrador actual.');
    }
    await deleteIdentity(identityRepository, USER_ROLE.ADMIN, req.params.id);
    res.status(204).send();
  }));

  router.get('/clients/:id/orders', authenticate, (req, res, next) => {
    const client = identityRepository.getClientById(req.params.id);
    if (!client) {
      next(new NotFoundError('Cliente no encontrado.'));
      return;
    }
    if (req.user.role !== USER_ROLE.ADMIN && client.userId !== req.user.id) {
      next(new AuthorizationError());
      return;
    }
    res.json({ success: true, data: orderRepository.listByClient(client.id) });
  });

  return router;
}
