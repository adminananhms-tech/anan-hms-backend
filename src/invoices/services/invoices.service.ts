import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateInvoiceDto } from '@clinic-management/validation';

@Injectable()
export class InvoicesService {
  constructor(private prisma: PrismaService) {}

  async create(clinicId: string, dto: CreateInvoiceDto) {
    // Validate patient belongs to clinic
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient || patient.clinicId !== clinicId) {
      throw new NotFoundException('Patient record not found.');
    }

    // Generate Invoice Number: INV-YYYYMMDD-XXXX
    const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const count = await this.prisma.invoice.count({
      where: {
        clinicId,
        invoiceNumber: {
          startsWith: `INV-${dateStr}-`,
        },
      },
    });
    const seq = (count + 1).toString().padStart(4, '0');
    const invoiceNumber = `INV-${dateStr}-${seq}`;

    // Verify billing math on backend (accepts either `price` or `unitPrice` to prevent silent ₹0 invoices)
    let calcSubtotal = 0;
    for (const item of dto.items) {
      const unitRate = Number(item.price ?? item.unitPrice) || 0;
      const qty = Number(item.quantity) || 1;
      if (unitRate < 0 || qty <= 0) {
        throw new BadRequestException(
          'Invoice item price and quantity must be valid positive values.',
        );
      }
      calcSubtotal += unitRate * qty;
    }
    const discount = Number(dto.discount) || 0;
    const tax = Number(dto.tax) || 0;
    const total = Math.max(0, calcSubtotal - discount + tax);

    return this.prisma.invoice.create({
      data: {
        invoiceNumber,
        clinicId,
        patientId: dto.patientId,
        appointmentId: dto.appointmentId || null,
        consultationId: dto.consultationId || null,
        items: dto.items,
        subtotal: calcSubtotal,
        discount,
        tax,
        total,
        paid: 0,
        outstanding: total,
        status: dto.status || 'PENDING',
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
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
      },
    });
  }

  async findAll(
    clinicId: string,
    query: { patientId?: string; status?: string; search?: string },
  ) {
    const where: any = { clinicId };
    if (query.patientId) {
      where.patientId = query.patientId;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.search) {
      where.OR = [
        { invoiceNumber: { contains: query.search, mode: 'insensitive' } },
        {
          patient: {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { patientCode: { contains: query.search, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    return this.prisma.invoice.findMany({
      where,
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
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, clinicId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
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
        payments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }

    if (invoice.clinicId !== clinicId) {
      throw new ForbiddenException('You do not have access to this record.');
    }

    return invoice;
  }

  async cancel(id: string, clinicId: string) {
    const invoice = await this.findOne(id, clinicId);
    if (invoice.status === 'PAID' || invoice.status === 'PARTIALLY_PAID') {
      throw new BadRequestException('Cannot cancel an invoice with payments.');
    }

    return this.prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: 'CANCELLED' },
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
      },
    });
  }

  async refund(id: string, clinicId: string) {
    const invoice = await this.findOne(id, clinicId);
    if (invoice.status !== 'PAID' && invoice.status !== 'PARTIALLY_PAID') {
      throw new BadRequestException(
        'Only paid or partially paid invoices can be refunded.',
      );
    }

    return this.prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        status: 'REFUNDED',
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
      },
    });
  }
}
