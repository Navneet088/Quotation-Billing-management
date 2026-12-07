/**
 * Idempotent demo seed.
 *
 *   npm run prisma:seed
 *
 * Creates a separate demo owner (demo@quotebill.local / Demo@12345) with five
 * clients, ten catalogue items and one quotation per status. Running it twice
 * changes nothing, and it never touches the real owner's workspace.
 */
import { PrismaClient, QuotationStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

const DEMO_EMAIL = 'demo@quotebill.local';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@12345';

interface SeedClient {
  name: string;
  contactPerson: string;
  mobile: string;
  email: string;
  gstin?: string;
  state: string;
  stateCode: string;
  city: string;
  billingAddress: string;
  customerType: 'B2B' | 'B2C';
  gstRegistered: 'YES' | 'NO';
}

const CLIENTS: SeedClient[] = [
  { name: 'Rao Furnishings', contactPerson: 'Meera Rao', mobile: '9820011122', email: 'meera@raofurnishings.in', gstin: '27AAACR1234F1Z5', state: 'Maharashtra', stateCode: '27', city: 'Mumbai', billingAddress: '12 Linking Road, Bandra West', customerType: 'B2B', gstRegistered: 'YES' },
  { name: 'Patel Interiors', contactPerson: 'Hardik Patel', mobile: '9898022233', email: 'hardik@patelinteriors.in', gstin: '24AABCP5678G1Z2', state: 'Gujarat', stateCode: '24', city: 'Ahmedabad', billingAddress: '44 CG Road, Navrangpura', customerType: 'B2B', gstRegistered: 'YES' },
  { name: 'Nair Hospitality LLP', contactPerson: 'Anita Nair', mobile: '9847033344', email: 'anita@nairhospitality.in', gstin: '29AABCN9012H1Z9', state: 'Karnataka', stateCode: '29', city: 'Bengaluru', billingAddress: '8 MG Road, Indiranagar', customerType: 'B2B', gstRegistered: 'YES' },
  { name: 'Khan Retail', contactPerson: 'Imran Khan', mobile: '9811044455', email: 'imran@khanretail.in', state: 'Delhi', stateCode: '07', city: 'New Delhi', billingAddress: '22 Karol Bagh Main Market', customerType: 'B2C', gstRegistered: 'NO' },
  { name: 'Verma Constructions', contactPerson: 'Rakesh Verma', mobile: '9935055566', email: 'rakesh@vermaconstructions.in', gstin: '09AABCV3456J1Z4', state: 'Uttar Pradesh', stateCode: '09', city: 'Lucknow', billingAddress: 'Plot 7, Gomti Nagar', customerType: 'B2B', gstRegistered: 'YES' },
];

const PRODUCTS = [
  { sku: 'DEMO-SOFA-3', name: 'Three-seat fabric sofa', unit: 'NOS', sellingPrice: 24500, purchasePrice: 18000, gstRate: 18, hsnSac: '9401', description: 'Hardwood frame, premium upholstery' },
  { sku: 'DEMO-CHAIR-1', name: 'Ergonomic office chair', unit: 'NOS', sellingPrice: 6200, purchasePrice: 4300, gstRate: 18, hsnSac: '9401' },
  { sku: 'DEMO-TABLE-D', name: 'Solid wood dining table', unit: 'NOS', sellingPrice: 18500, purchasePrice: 13200, gstRate: 18, hsnSac: '9403' },
  { sku: 'DEMO-BED-K', name: 'King-size storage bed', unit: 'NOS', sellingPrice: 32000, purchasePrice: 24500, gstRate: 18, hsnSac: '9403' },
  { sku: 'DEMO-WARD-2', name: 'Two-door wardrobe', unit: 'NOS', sellingPrice: 21000, purchasePrice: 15500, gstRate: 18, hsnSac: '9403' },
  { sku: 'DEMO-MATT-Q', name: 'Orthopaedic mattress (queen)', unit: 'NOS', sellingPrice: 14500, purchasePrice: 9800, gstRate: 18, hsnSac: '9404' },
  { sku: 'DEMO-CURT-C', name: 'Custom curtain set', unit: 'SET', sellingPrice: 3800, purchasePrice: 2200, gstRate: 12, hsnSac: '6303', isService: false },
  { sku: 'DEMO-DESIGN', name: 'Interior design consultation', unit: 'HRS', sellingPrice: 1800, purchasePrice: 0, gstRate: 18, hsnSac: '998391', isService: true },
  { sku: 'DEMO-INSTALL', name: 'Installation & assembly', unit: 'NOS', sellingPrice: 2500, purchasePrice: 1200, gstRate: 18, hsnSac: '998719', isService: true },
  { sku: 'DEMO-MAINT', name: 'Annual maintenance plan', unit: 'YR', sellingPrice: 9500, purchasePrice: 0, gstRate: 18, hsnSac: '998719', isService: true },
];

type SeedLine = { sku: string; quantity: number };

const QUOTATIONS: { suffix: string; status: QuotationStatus; client: number; dateOffset: number; validityDays: number; subject: string; lines: SeedLine[] }[] = [
  {
    suffix: '0001', status: 'DRAFT', client: 0, dateOffset: -2, validityDays: 15,
    subject: 'Lounge refurbishment â€” phase 1',
    lines: [{ sku: 'DEMO-SOFA-3', quantity: 4 }, { sku: 'DEMO-CURT-C', quantity: 6 }],
  },
  {
    suffix: '0002', status: 'SENT', client: 1, dateOffset: -5, validityDays: 15,
    subject: 'Office fit-out quotation',
    lines: [{ sku: 'DEMO-CHAIR-1', quantity: 18 }, { sku: 'DEMO-DESIGN', quantity: 12 }, { sku: 'DEMO-INSTALL', quantity: 1 }],
  },
  {
    suffix: '0003', status: 'ACCEPTED', client: 2, dateOffset: -20, validityDays: 30,
    subject: 'Guest room furniture package',
    lines: [{ sku: 'DEMO-BED-K', quantity: 8 }, { sku: 'DEMO-MATT-Q', quantity: 8 }, { sku: 'DEMO-WARD-2', quantity: 8 }],
  },
  {
    suffix: '0004', status: 'REJECTED', client: 3, dateOffset: -28, validityDays: 10,
    subject: 'Retail showroom seating',
    lines: [{ sku: 'DEMO-CHAIR-1', quantity: 10 }, { sku: 'DEMO-TABLE-D', quantity: 2 }],
  },
  {
    suffix: '0005', status: 'EXPIRED', client: 4, dateOffset: -45, validityDays: 7,
    subject: 'Site office furniture (expired sample)',
    lines: [{ sku: 'DEMO-TABLE-D', quantity: 3 }, { sku: 'DEMO-CHAIR-1', quantity: 12 }],
  },
];

function money(value: number) {
  return Math.round(value * 100) / 100;
}

async function main() {
  const existingUser = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const user = existingUser
    ? await prisma.user.update({ where: { id: existingUser.id }, data: { passwordHash } })
    : await prisma.user.create({
        data: {
          fullName: 'Demo Owner',
          email: DEMO_EMAIL,
          mobile: '9000000000',
          passwordHash,
          language: 'EN',
        },
      });

  const business = await prisma.business.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      name: 'Shree Ganesh Traders',
      businessType: 'Furniture retail & interior projects',
      category: 'Furniture & Interiors',
      contactPerson: 'Demo Owner',
      email: DEMO_EMAIL,
      mobile: '9000000000',
      website: 'www.shreeganeshtraders.example',
      addressLine1: 'Shop 12, Furniture Market',
      addressLine2: 'Andheri East',
      city: 'Mumbai',
      state: 'Maharashtra',
      stateCode: '27',
      pincode: '400069',
      gstRegistered: true,
      gstin: '27AABCS1234K1Z8',
      pan: 'AABCS1234K',
      gstState: 'Maharashtra',
      registrationType: 'REGULAR',
      bankName: 'HDFC Bank',
      accountHolder: 'Shree Ganesh Traders',
      accountNumber: '50100123456789',
      ifsc: 'HDFC0000123',
      bankBranch: 'Andheri East',
      upiId: 'shreeganesh@upi',
      signatoryName: 'Demo Owner',
      defaultValidityDays: 15,
      defaultTerms: '1. Prices are valid for 15 days.\n2. 50% advance with purchase order.\n3. Delivery within 3 weeks of confirmation.',
      paymentTerms: '50% advance, balance before dispatch',
      deliveryTimeline: '3 weeks from order confirmation',
      warranty: '12 months against manufacturing defects',
      thankYouMessage: 'Thank you for your business!',
    },
  });

  const customers = [] as { id: string; name: string }[];
  for (const client of CLIENTS) {
    const found = await prisma.customer.findFirst({ where: { businessId: business.id, name: client.name } });
    const customer = found
      ? await prisma.customer.update({ where: { id: found.id }, data: { ...client } })
      : await prisma.customer.create({ data: { ...client, businessId: business.id } });
    customers.push({ id: customer.id, name: customer.name });
  }

  const products = new Map<string, { id: string; name: string; hsnSac: string | null; unit: string; gstRate: number; sellingPrice: number }>();
  for (const product of PRODUCTS) {
    const saved = await prisma.product.upsert({
      where: { businessId_sku: { businessId: business.id, sku: product.sku } },
      update: { ...product },
      create: { ...product, businessId: business.id },
    });
    products.set(product.sku, {
      id: saved.id,
      name: saved.name,
      hsnSac: saved.hsnSac,
      unit: saved.unit,
      gstRate: Number(saved.gstRate),
      sellingPrice: Number(saved.sellingPrice),
    });
  }

  let created = 0;
  for (const quote of QUOTATIONS) {
    const number = `DEMO/QT/2026/${quote.suffix}`;
    const exists = await prisma.quotation.findUnique({ where: { number } });
    if (exists) continue;

    const date = new Date();
    date.setDate(date.getDate() + quote.dateOffset);
    const validUntil = new Date(date);
    validUntil.setDate(validUntil.getDate() + quote.validityDays);

    // Intra-state GST: 9% CGST + 9% SGST.
    let subtotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    const itemRows = quote.lines.map((line, position) => {
      const product = products.get(line.sku)!;
      const taxable = money(product.sellingPrice * line.quantity);
      const tax = money(taxable * (product.gstRate / 200));
      subtotal += taxable;
      cgstTotal += tax;
      sgstTotal += tax;
      return {
        productId: product.id,
        position,
        name: product.name,
        hsnSac: product.hsnSac,
        unit: product.unit,
        quantity: line.quantity,
        rate: product.sellingPrice,
        discountPct: 0,
        discountAmt: 0,
        overallDiscountAmt: 0,
        gstRate: product.gstRate,
        taxable,
        cgst: tax,
        sgst: tax,
        igst: 0,
        total: money(taxable + tax * 2),
      };
    });
    const grandTotal = money(subtotal + cgstTotal + sgstTotal);
    const client = customers[quote.client];

    await prisma.quotation.create({
      data: {
        businessId: business.id,
        number,
        customerId: client.id,
        date,
        validUntil,
        status: quote.status,
        taxType: 'INTRA_STATE',
        subject: quote.subject,
        subtotal: money(subtotal),
        taxableTotal: money(subtotal),
        cgstTotal: money(cgstTotal),
        sgstTotal: money(sgstTotal),
        igstTotal: 0,
        grandTotal,
        notes: 'Demo record generated by prisma/seed.ts',
        terms: business.defaultTerms,
        paymentTerms: business.paymentTerms,
        deliveryTimeline: business.deliveryTimeline,
        warranty: business.warranty,
        customerSnapshot: {
          name: client.name,
          gstin: null,
          gstRegistered: 'UNKNOWN',
          address: null,
          mobile: null,
          email: null,
          state: null,
          city: null,
          pincode: null,
          country: 'India',
        },
        companySnapshot: {
          name: business.name,
          gstin: business.gstin,
          pan: business.pan,
          address: [business.addressLine1, business.addressLine2].filter(Boolean).join(', '),
          city: business.city,
          state: business.state,
          stateCode: business.stateCode,
          pincode: business.pincode,
          country: business.country,
          mobile: business.mobile,
          email: business.email,
          website: business.website,
          bankName: business.bankName,
          accountHolder: business.accountHolder,
          accountNumber: business.accountNumber,
          ifsc: business.ifsc,
          bankBranch: business.bankBranch,
          upiId: business.upiId,
          logoPath: business.logoPath,
          signaturePath: business.signaturePath,
          stampPath: business.stampPath,
          termsConditions: business.defaultTerms,
          brandColor: business.brandColor,
          logoPosition: business.logoPosition,
          showGst: business.showGst,
          showBank: business.showBank,
          showSignature: business.showSignature,
          showStamp: business.showStamp,
          showDescriptions: business.showDescriptions,
          pdfFooter: business.pdfFooter,
          signatoryName: business.signatoryName,
          thankYouMessage: business.thankYouMessage,
        },
        publicToken: randomUUID(),
        items: { create: itemRows },
      },
    });
    created += 1;
  }

  console.log(`Demo workspace ready: ${customers.length} clients, ${PRODUCTS.length} products, ${created} new quotations.`);
  console.log(`Login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
