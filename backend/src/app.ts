import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { requireAuth } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error';
import { asyncHandler } from './utils/http';
import { requireCsrf } from './utils/cookies';
import {
  contentTypeForKey,
  isSafeStorageKey,
  readUpload,
  storageBackendLabel,
} from './services/storage.service';
import authRoutes from './routes/auth.routes';
import companyRoutes from './routes/company.routes';
import templateRoutes from './routes/template.routes';
import customerRoutes from './routes/customer.routes';
import supplierRoutes from './routes/supplier.routes';
import productRoutes from './routes/product.routes';
import dashboardRoutes from './routes/dashboard.routes';
import notificationRoutes from './routes/notification.routes';
import quotationRoutes from './routes/quotation.routes';
import invoiceRoutes from './routes/invoice.routes';
import receiptRoutes from './routes/receipt.routes';
import proformaRoutes from './routes/proforma.routes';
import purchaseOrderRoutes from './routes/purchaseOrder.routes';
import deliveryNoteRoutes from './routes/deliveryNote.routes';
import creditNoteRoutes from './routes/creditNote.routes';
import debitNoteRoutes from './routes/debitNote.routes';
import expenseRoutes from './routes/expense.routes';
import reportRoutes from './routes/report.routes';
import searchRoutes from './routes/search.routes';
import settingsRoutes from './routes/settings.routes';
import backupRoutes from './routes/backup.routes';
import ownerRoutes from './routes/owner.routes';
import publicRoutes from './routes/public.routes';
import publicInvoiceRoutes from './routes/public-invoice.routes';
import aiRoutes from './routes/ai.routes';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind nginx (docker compose / any reverse proxy): trust the proxy chain so
  // express-rate-limit keys on the real client IP from X-Forwarded-For.
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', database: 'connected', storage: storageBackendLabel() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'unreachable', storage: storageBackendLabel() });
    }
  });

  app.use('/api/auth', authRoutes);

  // Uploaded logos/signatures/bills are proxied through the API so they work
  // identically from local disk or Supabase Storage, and stay behind auth.
  app.get(
    '/uploads/:key',
    requireAuth,
    asyncHandler(async (req, res) => {
      const key = req.params.key;
      if (!isSafeStorageKey(key)) {
        res.status(400).json({ error: 'Invalid file key' });
        return;
      }
      try {
        const file = await readUpload(key);
        res.setHeader('Content-Type', contentTypeForKey(key));
        res.setHeader('Cache-Control', 'private, max-age=86400');
        res.send(file);
      } catch (err) {
        console.warn(`Upload "${key}" could not be read:`, (err as Error).message);
        res.status(404).json({ error: 'File not found' });
      }
    }),
  );

  // All business routers mount below this line (added module by module in later phases).
  const api = express.Router();
  api.use(requireAuth);
  // Cookie-authenticated writes must echo the CSRF token. Bearer API clients
  // are exempt because browsers never attach their credentials automatically.
  api.use(requireCsrf);

  api.use('/dashboard', dashboardRoutes);
  api.use('/notifications', notificationRoutes);
  api.use('/company', companyRoutes);
  api.use('/templates', templateRoutes);
  api.use('/customers', customerRoutes);
  api.use('/suppliers', supplierRoutes);
  api.use('/products', productRoutes);
  api.use('/quotations', quotationRoutes);
  api.use('/invoices', invoiceRoutes);
  api.use('/receipts', receiptRoutes);
  api.use('/proforma-invoices', proformaRoutes);
  api.use('/purchase-orders', purchaseOrderRoutes);
  api.use('/delivery-notes', deliveryNoteRoutes);
  api.use('/credit-notes', creditNoteRoutes);
  api.use('/debit-notes', debitNoteRoutes);
  api.use('/expenses', expenseRoutes);
  api.use('/reports', reportRoutes);
  api.use('/search', searchRoutes);
  api.use('/settings', settingsRoutes);
  api.use('/backup', backupRoutes);
  api.use('/owner', ownerRoutes);
  api.use('/ai', aiRoutes);

  // Public share links live outside the auth-protected api router.
  app.use('/api/public/quotations', publicRoutes);
  app.use('/api/public/invoices', publicInvoiceRoutes);

  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
