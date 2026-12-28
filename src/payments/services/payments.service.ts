import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreatePaymentDto,
  VerifyPaymentDto,
} from '@clinic-management/validation';
import * as crypto from 'crypto';

// WARNING: Never hardcode payment webhook secrets in source code.
// Configure PAYMENT_WEBHOOK_SECRET in backend environment variables before enabling live gateways.
const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || '';

@Injectable()
export class PaymentsService {
  constructor(private prisma: PrismaService) {}

  async create(clinicId: string, invoiceId: string, dto: CreatePaymentDto) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }

    if (invoice.clinicId !== clinicId) {
      throw new ForbiddenException('You do not have access to this record.');
    }

    if (invoice.status === 'CANCELLED' || invoice.status === 'PAID') {
      throw new BadRequestException(
        'Cannot record payment against this invoice status.',
      );
    }

    const amount = Number(dto.amount) || 0;
    if (amount <= 0 || amount > invoice.outstanding) {
      throw new BadRequestException('Invalid payment amount.');
    }

    const payment = await this.prisma.payment.create({
      data: {
        invoiceId: invoice.id,
        clinicId,
        amount,
        method: dto.method,
        status: 'COMPLETED',
        transactionId:
          dto.transactionId ||
          `TXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      },
    });

    // Update invoice calculations
    const updatedPaid = invoice.paid + amount;
    const updatedOutstanding = Math.max(0, invoice.total - updatedPaid);
    const updatedStatus = updatedOutstanding === 0 ? 'PAID' : 'PARTIALLY_PAID';

    await this.prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        paid: updatedPaid,
        outstanding: updatedOutstanding,
        status: updatedStatus,
      },
    });

    return payment;
  }

  async initiateOnlinePayment(clinicId: string, invoiceId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }

    if (invoice.clinicId !== clinicId) {
      throw new ForbiddenException('You do not have access to this record.');
    }

    // Generate mock gateway session payload
    const orderId = `ord_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const paymentSessionId = `session_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    return {
      orderId,
      paymentSessionId,
      amount: invoice.outstanding,
      invoiceId: invoice.id,
    };
  }

  async verifyWebhookPayment(dto: VerifyPaymentDto) {
    if (!WEBHOOK_SECRET) {
      throw new BadRequestException(
        'Online payment webhook secret is not configured on the server.',
      );
    }

    // 1. Recalculate signature locally
    const payload = `${dto.orderId}|${dto.paymentSessionId}|${dto.status}|${dto.amount}`;
    const expectedSignature = crypto
      .createHmac('sha256', WEBHOOK_SECRET)
      .update(payload)
      .digest('hex');

    // 2. Security validation check
    if (dto.signature !== expectedSignature) {
      throw new ForbiddenException('Invalid webhook signature verification.');
    }

    if (dto.status !== 'SUCCESS') {
      throw new BadRequestException('Transaction was not successful.');
    }

    // 3. Process database updates inside transaction context
    return this.prisma.$transaction(async (tx) => {
      // Extract invoiceId from session format: `session_<invoiceId>_<timestamp>`
      const parts = dto.paymentSessionId.split('_');
      const invoiceId = parts[1];
      if (!invoiceId) {
        throw new BadRequestException('Invoice ID not found in session.');
      }

      const activeInvoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
      });

      if (!activeInvoice) {
        throw new NotFoundException('Invoice not found.');
      }

      if (activeInvoice.status === 'PAID') {
        return { success: true, message: 'Invoice already processed.' };
      }

      // Record online payment row
      const payment = await tx.payment.create({
        data: {
          invoiceId: activeInvoice.id,
          clinicId: activeInvoice.clinicId,
          amount: dto.amount,
          method: 'ONLINE',
          status: 'COMPLETED',
          transactionId: dto.orderId,
          gatewayMetadata: {
            paymentSessionId: dto.paymentSessionId,
            status: dto.status,
            signature: dto.signature,
          },
        },
      });

      // Update invoice calculations
      const updatedPaid = activeInvoice.paid + dto.amount;
      const updatedOutstanding = Math.max(0, activeInvoice.total - updatedPaid);
      const updatedStatus =
        updatedOutstanding === 0 ? 'PAID' : 'PARTIALLY_PAID';

      await tx.invoice.update({
        where: { id: activeInvoice.id },
        data: {
          paid: updatedPaid,
          outstanding: updatedOutstanding,
          status: updatedStatus,
        },
      });

      return {
        success: true,
        paymentId: payment.id,
        invoiceStatus: updatedStatus,
      };
    });
  }

  async findAll(clinicId: string, invoiceId?: string) {
    const where: any = { clinicId };
    if (invoiceId) {
      where.invoiceId = invoiceId;
    }
    return this.prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }
}
