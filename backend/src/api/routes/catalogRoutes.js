import { Router } from 'express';
import { listCategories, createCategory, updateCategory, deleteCategory } from '../../application/usecases/categoryUseCases.js';
import { listProducts, createProduct, updateProduct, deleteProduct } from '../../application/usecases/productUseCases.js';
import { USER_ROLE } from '../../domain/roles.js';
import { requireAuthentication, requireRoles } from '../middleware/authentication.js';

export function buildCatalogRoutes({ categoryRepository, productRepository, identityRepository }) {
  const router = Router();
  const adminsOnly = [
    requireAuthentication(identityRepository),
    requireRoles(USER_ROLE.ADMIN),
  ];

  router.get('/categories', async (_req, res, next) => {
    try {
      const categories = await listCategories(categoryRepository);
      res.json({ success: true, data: categories });
    } catch (error) {
      next(error);
    }
  });

  router.post('/categories', ...adminsOnly, async (req, res, next) => {
    try {
      const category = await createCategory(categoryRepository, req.body);
      res.status(201).json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  });

  router.put('/categories/:id', ...adminsOnly, async (req, res, next) => {
    try {
      const category = await updateCategory(categoryRepository, req.params.id, req.body);
      res.json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/categories/:id', ...adminsOnly, async (req, res, next) => {
    try {
      await deleteCategory(categoryRepository, req.params.id);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.get('/products', async (req, res, next) => {
    try {
      const categoryId = req.query.categoryId ?? req.query.category_id ?? '';
      const products = await listProducts(productRepository, categoryId);
      res.json({ success: true, data: products });
    } catch (error) {
      next(error);
    }
  });

  router.post('/products', ...adminsOnly, async (req, res, next) => {
    try {
      const product = await createProduct(productRepository, req.body);
      res.status(201).json({ success: true, data: product });
    } catch (error) {
      next(error);
    }
  });

  router.put('/products/:id', ...adminsOnly, async (req, res, next) => {
    try {
      const product = await updateProduct(productRepository, req.params.id, req.body);
      res.json({ success: true, data: product });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/products/:id', ...adminsOnly, async (req, res, next) => {
    try {
      await deleteProduct(productRepository, req.params.id);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
