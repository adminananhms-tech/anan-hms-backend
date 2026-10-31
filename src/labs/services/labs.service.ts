import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateLabTestDto,
  CreateLabOrderDto,
  UpdateLabOrderDto,
} from '@clinic-management/validation';

@Injectable()
export class LabsService {
  constructor(private prisma: PrismaService) {}

  // Catalog CRUD
  async createTestCatalogItem(clinicId: string, dto: CreateLabTestDto) {
    const existing = await this.prisma.labTest.findUnique({
      where: {
        clinicId_name: {
          clinicId,
          name: dto.name,
        },
      },
    });

    if (existing) {
      throw new BadRequestException(
        'A test with this name already exists in the catalog.',
      );
    }

    return this.prisma.labTest.create({
      data: {
        clinicId,
        name: dto.name,
        price: Number(dto.price) || 0,
        sampleType: dto.sampleType,
        normalRange: dto.normalRange,
        units: dto.units,
      },
    });
  }

  async findAllCatalogItems(clinicId: string) {
    return this.prisma.labTest.findMany({
      where: { clinicId },
      orderBy: { name: 'asc' },
    });
  }

  async deleteTestCatalogItem(id: string, clinicId: string) {
    const test = await this.prisma.labTest.findUnique({
      where: { id },
    });
    if (!test || test.clinicId !== clinicId) {
      throw new NotFoundException('Catalog test not found.');
    }
    await this.prisma.labTest.delete({
      where: { id },
    });
    return { success: true };
  }

  // Lab Orders Queue
  async createOrder(
    clinicId: string,
    doctorId: string,
    dto: CreateLabOrderDto,
  ) {
    // Validate patient
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient || patient.clinicId !== clinicId) {
      throw new NotFoundException('Patient record not found.');
    }

    // Resolve test from catalog
    const catalogTest = await this.prisma.labTest.findFirst({
      where: {
        clinicId,
        name: { equals: dto.testName, mode: 'insensitive' },
      },
    });

    const price = catalogTest ? catalogTest.price : 0;
    const sampleType = catalogTest ? catalogTest.sampleType : 'Blood';
    const normalRange = catalogTest ? catalogTest.normalRange : 'N/A';
    const units = catalogTest ? catalogTest.units : 'N/A';

    return this.prisma.labOrder.create({
      data: {
        clinicId,
        patientId: dto.patientId,
        doctorId,
        consultationId: dto.consultationId || null,
        testName: dto.testName,
        price,
        sampleType,
        normalRange,
        units,
        status: 'ORDERED',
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
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });
  }

  async findAllOrders(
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
        { testName: { contains: query.search, mode: 'insensitive' } },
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

    return this.prisma.labOrder.findMany({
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
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOneOrder(id: string, clinicId: string) {
    const order = await this.prisma.labOrder.findUnique({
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
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Lab order not found.');
    }
    if (order.clinicId !== clinicId) {
      throw new ForbiddenException('You do not have access to this record.');
    }

    return order;
  }

  async updateOrder(id: string, clinicId: string, dto: UpdateLabOrderDto) {
    const order = await this.findOneOrder(id, clinicId);

    const updateData: any = {};
    if (dto.status) {
      updateData.status = dto.status;
      if (dto.status === 'SAMPLE_COLLECTED') {
        updateData.collectedAt = new Date();
      } else if (dto.status === 'COMPLETED') {
        updateData.completedAt = new Date();
      }
    }
    if (dto.resultValue !== undefined) {
      updateData.resultValue = dto.resultValue;
    }
    if (dto.reportFileUrl !== undefined) {
      updateData.reportFileUrl = dto.reportFileUrl;
    }
    if (dto.notes !== undefined) {
      updateData.notes = dto.notes;
    }

    return this.prisma.labOrder.update({
      where: { id: order.id },
      data: updateData,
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
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });
  }
}
