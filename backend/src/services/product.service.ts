import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { ListQuery, skipTake } from '../utils/pagination';

export interface ProductListQuery extends ListQuery {
  category?: string;
  type?: 'PRODUCT' | 'SERVICE';
  active?: 'true' | 'false';
}

export function buildWhere(q: ProductListQuery, businessId = currentBusinessId()): Prisma.ProductWhereInput {
  const where: Prisma.ProductWhereInput = { businessId, deletedAt: null };
  if (q.q) {
    where.OR = [
      { name: { contains: q.q, mode: 'insensitive' } },
      { sku: { contains: q.q } },
      { hsnSac: { contains: q.q } },
      { description: { contains: q.q, mode: 'insensitive' } },
    ];
  }
  if (q.category) where.category = { name: q.category };
  if (q.type === 'SERVICE') where.isService = true;
  if (q.type === 'PRODUCT') where.isService = false;
  if (q.active === 'true') where.isActive = true;
  if (q.active === 'false') where.isActive = false;
  return where;
}

export async function list(q: ProductListQuery, businessId = currentBusinessId()) {
  const where = buildWhere(q, businessId);
  const orderBy: Prisma.ProductOrderByWithRelationInput =
    q.sort === 'name' ? { name: q.order } : q.sort === 'price' ? { sellingPrice: q.order } : { createdAt: q.order };

  const [items, total] = await prisma.$transaction([
    prisma.product.findMany({ where, orderBy, ...skipTake(q), include: { category: true } }),
    prisma.product.count({ where }),
  ]);
  return { items, total };
}

export async function categories(businessId = currentBusinessId()) {
  return prisma.productCategory.findMany({
    where: { businessId, deletedAt: null },
    orderBy: { name: 'asc' },
    include: { _count: { select: { products: { where: { deletedAt: null } } } } },
  });
}

/** Resolves (or creates) a category by name; '' or null keeps the product uncategorized. */
export async function resolveCategory(
  name?: string | null,
  businessId = currentBusinessId(),
  tx: Prisma.TransactionClient = prisma,
) {
  if (!name || name.trim() === '') return null;
  const trimmed = name.trim();
  const existing = await tx.productCategory.upsert({
    where: { businessId_name: { businessId, name: trimmed } },
    create: { businessId, name: trimmed },
    update: {},
  });
  return existing.id;
}

/** Snapshot used by document services so issued documents never change when the product changes. */
export function itemSnapshot(product: {
  name: string;
  description?: string | null;
  hsnSac?: string | null;
  unit: string;
  sellingPrice: Prisma.Decimal;
  gstRate: Prisma.Decimal;
}) {
  return {
    name: product.name,
    description: product.description ?? null,
    hsnSac: product.hsnSac ?? null,
    unit: product.unit,
    rate: product.sellingPrice,
    gstRate: product.gstRate,
  };
}
