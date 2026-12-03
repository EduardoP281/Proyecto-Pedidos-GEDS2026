import { Router } from 'express';
import authRoutes from './auth.routes.js';
import categoryRoutes from './category.routes.js';
import productRoutes from './product.routes.js';
import {
  acceptOrderDelivery,
  createOrder,
  getMyOrders,
  getAllOrders,
  getOrderById,
  updateOrderStatus,
} from '../../adapters/controllers/OrderController.js';
import { getUsers } from '../../adapters/controllers/UserController.js';
import { verifyToken } from '../middlewares/auth.middleware.js';
import { authorizeRoles } from '../middlewares/roles.middleware.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
router.get('/users', verifyToken, authorizeRoles('admin'), getUsers);

router.post('/orders', verifyToken, createOrder);
router.get('/orders/my', verifyToken, getMyOrders);
router.get('/orders/my-orders', verifyToken, getMyOrders);
router.get('/orders', verifyToken, authorizeRoles('admin', 'repartidor'), getAllOrders);
router.get('/orders/:id', verifyToken, getOrderById);
router.post('/orders/:id/accept', verifyToken, authorizeRoles('admin', 'repartidor'), acceptOrderDelivery);
router.patch('/orders/:id/status', verifyToken, authorizeRoles('admin', 'repartidor'), updateOrderStatus);
router.put('/orders/:id/status', verifyToken, authorizeRoles('admin', 'repartidor'), updateOrderStatus);

export default router;