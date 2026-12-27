/**
 * File: pharmacy.service.ts
 *
 * Purpose:
 * Core business logic and database orchestration for hospital pharmacy management,
 * formulary catalog, batch FEFO stock tracking, supplier management, and dispensing.
 *
 * Why this file exists:
 * Hospitals require specialized medication supply chains where patient safety depends
 * on avoiding expired drugs, preventing stockouts of critical molecules, and ensuring
 * atomic stock deductions during doctor prescription dispensing.
 *
 * Important:
 * - Atomic Transactions: Stock deduction must run within `prisma.$transaction`.
 * - FEFO Enforcement: Always sort batches by `expiryDate ASC` and block dispensing expired batches.
 * - Multi-Tenant Isolation: All queries are strictly scoped by `clinicId`.
 *
 * Related features:
 * In-House Pharmacy, Consultation E-Prescribing, IPD Medication Charts, Billing Ledger
 */

import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreatePharmacyItemDto } from '../dto/create-pharmacy-item.dto';
import { CreateBatchDto } from '../dto/create-batch.dto';
import { CreateSupplierDto } from '../dto/create-supplier.dto';
import { CreateDispenseDto } from '../dto/create-dispense.dto';

@Injectable()
export class PharmacyService {
  constructor(private prisma: PrismaService) {}

  /**
   * Function: getItems
   *
   * Why:
   * Retrieves all medications and consumables in the clinic's formulary with live aggregated
   * stock counts across all active batches and automatic reorder flags.
   *
   * Business rule:
   * Only active batches (`expiryDate > NOW()`) contribute to the available stock count.
   *
   * Important / Constraints:
   * Multi-tenant scoped by clinicId. Does not reveal stock from other clinics.
   */
  async getItems(clinicId: string, search?: string, category?: string) {
    const where: any = { clinicId, isActive: true };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { genericName: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (category && category !== 'ALL') {
      where.category = category;
    }

    const items = await this.prisma.pharmacyItem.findMany({
      where,
      include: {
        batches: {
          where: {
            currentStock: { gt: 0 },
            expiryDate: { gt: new Date() },
          },
          orderBy: { expiryDate: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    return items.map((item) => {
      const totalStock = item.batches.reduce(
        (sum, b) => sum + b.currentStock,
        0,
      );
      return {
        ...item,
        totalStock,
        isLowStock: totalStock <= item.reorderLevel,
      };
    });
  }

  /**
   * Function: createItem
   *
   * Why:
   * Adds a new drug or consumable into the hospital's master formulary.
   *
   * Business rule:
   * Item names must be unique within a clinic to prevent duplicate catalog entries.
   *
   * Side effects / Dependencies:
   * Creates a master record in `pharmacy_items`.
   */
  async createItem(clinicId: string, dto: CreatePharmacyItemDto) {
    const existing = await this.prisma.pharmacyItem.findFirst({
      where: { clinicId, name: { equals: dto.name, mode: 'insensitive' } },
    });
    if (existing) {
      throw new BadRequestException(
        `An item named "${dto.name}" already exists in the formulary.`,
      );
    }

    return this.prisma.pharmacyItem.create({
      data: {
        clinicId,
        name: dto.name.trim(),
        genericName: dto.genericName.trim(),
        category: dto.category || 'TABLET',
        hsnCode: dto.hsnCode,
        scheduleType: dto.scheduleType || 'NORMAL',
        unit: dto.unit || 'STRIP',
        unitsPerPack: dto.unitsPerPack || 1,
        reorderLevel: dto.reorderLevel ?? 20,
        taxRatePercent: dto.taxRatePercent ?? 0,
      },
    });
  }

  /**
   * Function: getBatches
   *
   * Why:
   * Provides real-time visibility into all physical batches, their expiry status, and stock levels.
   *
   * Business rule:
   * Batches are categorized into ACTIVE, EXPIRING_SOON (within 90 days), and EXPIRED.
   * FEFO order is preserved by ordering by `expiryDate ASC`.
   */
  async getBatches(
    clinicId: string,
    itemId?: string,
    statusFilter?: 'all' | 'active' | 'expiring_soon' | 'expired',
  ) {
    const now = new Date();
    const ninetyDaysFromNow = new Date();
    ninetyDaysFromNow.setDate(now.getDate() + 90);

    const where: any = { clinicId };
    if (itemId) {
      where.itemId = itemId;
    }

    if (statusFilter === 'active') {
      where.expiryDate = { gt: ninetyDaysFromNow };
      where.currentStock = { gt: 0 };
    } else if (statusFilter === 'expiring_soon') {
      where.expiryDate = { lte: ninetyDaysFromNow, gt: now };
      where.currentStock = { gt: 0 };
    } else if (statusFilter === 'expired') {
      where.expiryDate = { lte: now };
    }

    const batches = await this.prisma.pharmacyBatch.findMany({
      where,
      include: {
        item: {
          select: {
            id: true,
            name: true,
            genericName: true,
            unit: true,
            scheduleType: true,
          },
        },
        supplier: { select: { id: true, name: true } },
      },
      orderBy: { expiryDate: 'asc' },
    });

    return batches.map((batch) => {
      const isExpired = batch.expiryDate <= now;
      const isExpiringSoon =
        !isExpired && batch.expiryDate <= ninetyDaysFromNow;
      return {
        ...batch,
        isExpired,
        isExpiringSoon,
      };
    });
  }

  /**
   * Function: createBatch
   *
   * Why:
   * Inwards newly purchased stock batches into inventory with pricing and expiry dates.
   *
   * Business rule:
   * Batch numbers must be unique per item within a clinic.
   * Expiry date cannot be in the past for inward stock.
   */
  async createBatch(clinicId: string, dto: CreateBatchDto) {
    const expiry = new Date(dto.expiryDate);
    if (isNaN(expiry.getTime())) {
      throw new BadRequestException('Invalid expiry date format.');
    }
    if (expiry <= new Date()) {
      throw new BadRequestException('Cannot inward an already expired batch.');
    }

    const item = await this.prisma.pharmacyItem.findFirst({
      where: { id: dto.itemId, clinicId },
    });
    if (!item) {
      throw new NotFoundException('Pharmacy item not found in this clinic.');
    }

    if (dto.supplierId) {
      const supplier = await this.prisma.pharmacySupplier.findFirst({
        where: { id: dto.supplierId, clinicId },
      });
      if (!supplier) {
        throw new NotFoundException('Supplier not found in this clinic.');
      }
    }

    const existingBatch = await this.prisma.pharmacyBatch.findFirst({
      where: {
        clinicId,
        itemId: dto.itemId,
        batchNumber: dto.batchNumber.trim(),
      },
    });
    if (existingBatch) {
      throw new BadRequestException(
        `Batch "${dto.batchNumber}" already exists for this medicine. Update the existing batch instead.`,
      );
    }

    return this.prisma.pharmacyBatch.create({
      data: {
        clinicId,
        itemId: dto.itemId,
        supplierId: dto.supplierId,
        batchNumber: dto.batchNumber.trim(),
        expiryDate: expiry,
        purchaseRate: Number(dto.purchaseRate),
        mrp: Number(dto.mrp),
        salePrice: Number(dto.salePrice),
        currentStock: Number(dto.currentStock),
        barcode: dto.barcode,
      },
      include: { item: true, supplier: true },
    });
  }

  /**
   * Function: getSuppliers
   *
   * Why:
   * Lists all pharmaceutical suppliers and wholesalers configured for the clinic.
   */
  async getSuppliers(clinicId: string) {
    return this.prisma.pharmacySupplier.findMany({
      where: { clinicId },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Function: createSupplier
   *
   * Why:
   * Registers a new drug supplier or wholesale vendor.
   *
   * Business rule:
   * Supplier names must be unique within the clinic.
   */
  async createSupplier(clinicId: string, dto: CreateSupplierDto) {
    const existing = await this.prisma.pharmacySupplier.findFirst({
      where: { clinicId, name: { equals: dto.name, mode: 'insensitive' } },
    });
    if (existing) {
      throw new BadRequestException(`Supplier "${dto.name}" already exists.`);
    }

    return this.prisma.pharmacySupplier.create({
      data: {
        clinicId,
        name: dto.name.trim(),
        contactName: dto.contactName?.trim(),
        dlNumber: dto.dlNumber?.trim(),
        gstin: dto.gstin?.trim(),
        phone: dto.phone.trim(),
        email: dto.email?.trim(),
        address: dto.address?.trim(),
        creditDays: dto.creditDays ?? 30,
      },
    });
  }

  /**
   * Function: dispense
   *
   * Why:
   * Dispenses medication from the pharmacy counter with atomic FEFO stock deduction
   * and immutable transaction auditing.
   *
   * Business rule:
   * 1. Cannot dispense expired batches.
   * 2. Cannot dispense more than the available current stock of a batch.
   * 3. Stock deduction must be atomic: if any item fails, the entire dispense rolls back.
   *
   * Side effects / Dependencies:
   * - Atomically updates `PharmacyBatch.currentStock`.
   * - Creates `PharmacyDispense` and `PharmacyDispenseItem` rows.
   */
  async dispense(clinicId: string, userId: string, dto: CreateDispenseDto) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException(
        'At least one medication item must be specified for dispensing.',
      );
    }

    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      // 1. Verify batches and check stocks
      let totalAmount = 0;
      const verifiedItems: {
        itemId: string;
        batchId: string;
        quantity: number;
        unitPrice: number;
        taxPercent: number;
        totalPrice: number;
      }[] = [];

      for (const itemDto of dto.items) {
        const batch = await tx.pharmacyBatch.findFirst({
          where: { id: itemDto.batchId, clinicId },
          include: { item: true },
        });

        if (!batch) {
          throw new NotFoundException(
            `Batch not found for item ${itemDto.itemId}`,
          );
        }

        // WARNING: Critical safety check. Under no circumstances may an expired batch be dispensed.
        if (batch.expiryDate <= now) {
          throw new BadRequestException(
            `Safety Violation: Batch "${batch.batchNumber}" for ${batch.item.name} expired on ${batch.expiryDate.toISOString().slice(0, 10)}. Dispense blocked.`,
          );
        }

        if (batch.currentStock < itemDto.quantity) {
          throw new BadRequestException(
            `Insufficient Stock: Batch "${batch.batchNumber}" for ${batch.item.name} has only ${batch.currentStock} units available, but ${itemDto.quantity} was requested.`,
          );
        }

        const unitPrice = itemDto.unitPrice ?? batch.salePrice;
        const lineTotal = unitPrice * itemDto.quantity;
        totalAmount += lineTotal;

        verifiedItems.push({
          itemId: batch.itemId,
          batchId: batch.id,
          quantity: itemDto.quantity,
          unitPrice,
          taxPercent: itemDto.taxPercent ?? 0,
          totalPrice: lineTotal,
        });

        // Atomic decrement
        await tx.pharmacyBatch.update({
          where: { id: batch.id },
          data: {
            currentStock: { decrement: itemDto.quantity },
          },
        });
      }

      const discount = dto.discountAmount ?? 0;
      const netAmount = Math.max(0, totalAmount - discount);

      // Generate human-readable dispense number
      const todayStr = now.toISOString().slice(0, 10).replace(/-/g, '');
      const countToday = await tx.pharmacyDispense.count({
        where: {
          clinicId,
          createdAt: {
            gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
          },
        },
      });
      const dispenseNumber = `DISP-${todayStr}-${String(countToday + 1).padStart(4, '0')}`;

      // Create dispense record
      const dispense = await tx.pharmacyDispense.create({
        data: {
          clinicId,
          dispenseNumber,
          patientId: dto.patientId,
          consultationId: dto.consultationId,
          admissionId: dto.admissionId,
          dispensedById: userId,
          totalAmount,
          discountAmount: discount,
          netAmount,
          notes: dto.notes,
          status: 'DISPENSED',
          items: {
            create: verifiedItems.map((vi) => ({
              itemId: vi.itemId,
              batchId: vi.batchId,
              quantity: vi.quantity,
              unitPrice: vi.unitPrice,
              taxPercent: vi.taxPercent,
              totalPrice: vi.totalPrice,
            })),
          },
        },
        include: {
          items: {
            include: {
              item: {
                select: { id: true, name: true, genericName: true, unit: true },
              },
              batch: {
                select: { id: true, batchNumber: true, expiryDate: true },
              },
            },
          },
          patient: {
            select: {
              id: true,
              patientCode: true,
              firstName: true,
              lastName: true,
              phone: true,
            },
          },
          dispensedByUser: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      });

      return dispense;
    });
  }

  /**
   * Function: getDispenses
   *
   * Why:
   * Returns historical dispensing audit records for billing verification and reporting.
   */
  async getDispenses(clinicId: string, limit = 50) {
    return this.prisma.pharmacyDispense.findMany({
      where: { clinicId },
      include: {
        items: {
          include: {
            item: {
              select: { id: true, name: true, genericName: true, unit: true },
            },
            batch: {
              select: { id: true, batchNumber: true, expiryDate: true },
            },
          },
        },
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
          },
        },
        dispensedByUser: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Function: getPrescriptionQueue
   *
   * Why:
   * Streams doctor e-prescriptions into the pharmacy queue so dispensers can prepare
   * medicines without waiting for paper slips.
   *
   * Business rule:
   * Only fetches completed consultations with a non-empty prescription payload.
   */
  async getPrescriptionQueue(clinicId: string) {
    const consultations = await this.prisma.consultation.findMany({
      where: {
        clinicId,
        status: 'COMPLETED',
        prescription: { not: null as any },
      },
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
          },
        },
        doctor: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    // Filter consultations that haven't been dispensed yet
    const consultationIds = consultations.map((c) => c.id);
    const existingDispenses = await this.prisma.pharmacyDispense.findMany({
      where: {
        clinicId,
        consultationId: { in: consultationIds },
      },
      select: { consultationId: true },
    });

    const dispensedConsultationIdSet = new Set(
      existingDispenses.map((d) => d.consultationId),
    );

    return consultations
      .filter((c) => !dispensedConsultationIdSet.has(c.id))
      .map((c) => ({
        consultationId: c.id,
        patient: c.patient,
        doctor: c.doctor,
        prescription: c.prescription,
        consultedAt: c.createdAt,
      }));
  }
}
