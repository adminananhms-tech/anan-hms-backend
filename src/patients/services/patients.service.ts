import { Injectable, HttpStatus, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreatePatientDto,
  UpdatePatientDto,
  CreateDocumentDto,
} from '@clinic-management/validation';
import { UserContext, UserRole, TimelineEvent } from '@clinic-management/types';
import { ERROR_CODES } from '@clinic-management/config';
import {
  AppException,
  NotFoundAppException,
  ForbiddenAppException,
  BadRequestAppException,
} from '../../common/exceptions/app-exception';

@Injectable()
export class PatientsService {
  private readonly logger = new Logger(PatientsService.name);

  constructor(private prisma: PrismaService) {}

  async create(user: UserContext, dto: CreatePatientDto) {
    try {
      const clinicId = user.clinicId;
      if (!clinicId) {
        throw new BadRequestAppException(
          ERROR_CODES.BAD_REQUEST,
          'Clinic context is required.',
        );
      }

      // Generate patient code PAT-XXXX
      const latestPatient = await this.prisma.patient.findFirst({
        where: { clinicId },
        orderBy: { patientCode: 'desc' },
      });

      let nextCode = 'PAT-1000';
      if (latestPatient) {
        const match = latestPatient.patientCode.match(/PAT-(\d+)/);
        if (match) {
          const lastNum = parseInt(match[1], 10);
          nextCode = `PAT-${lastNum + 1}`;
        }
      }

      return await this.prisma.patient.create({
        data: {
          clinicId,
          patientCode: nextCode,
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone,
          email: dto.email,
          dateOfBirth: new Date(dto.dateOfBirth),
          gender: dto.gender,
          address: dto.address,
          emergencyContact: dto.emergencyContact,
          demographics: dto.demographics,
        },
      });
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error creating patient: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async findAll(user: UserContext, search?: string) {
    try {
      const clinicId = user.clinicId;
      if (!clinicId) {
        throw new BadRequestAppException(
          ERROR_CODES.BAD_REQUEST,
          'Clinic context is required.',
        );
      }

      // If search filter is active
      const whereClause: any = { clinicId };
      if (search) {
        const cleanSearch = search.trim();
        whereClause.OR = [
          { patientCode: { contains: cleanSearch, mode: 'insensitive' } },
          { firstName: { contains: cleanSearch, mode: 'insensitive' } },
          { lastName: { contains: cleanSearch, mode: 'insensitive' } },
          { phone: { contains: cleanSearch } },
          { email: { contains: cleanSearch, mode: 'insensitive' } },
        ];
      }

      return await this.prisma.patient.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
      });
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error fetching patients: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async findOne(id: string, user: UserContext) {
    try {
      const patient = await this.prisma.patient.findUnique({
        where: { id },
        include: {
          patientDocuments: {
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (!patient) {
        throw new NotFoundAppException(
          ERROR_CODES.PATIENT_NOT_FOUND,
          'The requested patient record could not be found.',
        );
      }

      // Enforce Tenant isolation
      if (
        user.role !== UserRole.SUPER_ADMIN &&
        patient.clinicId !== user.clinicId
      ) {
        throw new ForbiddenAppException(
          ERROR_CODES.TENANT_ACCESS_DENIED,
          'You do not have access to this patient record across clinics.',
        );
      }

      return patient;
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error finding patient [${id}]: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async update(id: string, user: UserContext, dto: UpdatePatientDto) {
    try {
      const patient = await this.findOne(id, user);

      return await this.prisma.patient.update({
        where: { id: patient.id },
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone,
          email: dto.email,
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
          gender: dto.gender,
          address: dto.address,
          emergencyContact: dto.emergencyContact,
          demographics: dto.demographics,
        },
      });
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error updating patient [${id}]: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async remove(id: string, user: UserContext) {
    try {
      const patient = await this.findOne(id, user);

      await this.prisma.patient.delete({
        where: { id: patient.id },
      });

      return { success: true, message: 'Patient record deleted successfully.' };
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error deleting patient [${id}]: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getTimeline(id: string, user: UserContext): Promise<TimelineEvent[]> {
    try {
      const patient = await this.findOne(id, user);

      // Fetch upload events dynamically from PatientDocument
      const documents = await this.prisma.patientDocument.findMany({
        where: { patientId: patient.id },
        orderBy: { createdAt: 'desc' },
      });

      const docEvents: TimelineEvent[] = documents.map((doc) => ({
        id: doc.id,
        eventDate: doc.createdAt.toISOString(),
        category: 'document',
        title: `Uploaded Document: ${doc.name}`,
        description: `Type: ${doc.mimeType || 'Medical Document'} | File: ${doc.fileUrl}`,
        performedBy: 'Staff',
      }));

      // Fetch appointments
      const appointments = await this.prisma.appointment.findMany({
        where: { patientId: patient.id },
        include: {
          doctor: {
            select: { firstName: true, lastName: true },
          },
        },
        orderBy: { appointmentDate: 'desc' },
      });

      const apptEvents: TimelineEvent[] = appointments.map((appt) => ({
        id: appt.id,
        eventDate: appt.appointmentDate.toISOString(),
        category: 'appointment',
        title: `Appointment: ${appt.type || 'Consultation'} (${appt.status})`,
        description: `Doctor: Dr. ${appt.doctor?.firstName || ''} ${appt.doctor?.lastName || ''} | Status: ${appt.status}`,
        performedBy: `Dr. ${appt.doctor?.firstName || ''} ${appt.doctor?.lastName || ''}`,
      }));

      // Combine and sort chronologically descending
      const combined = [...docEvents, ...apptEvents].sort(
        (a, b) =>
          new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime(),
      );

      return combined;
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error fetching timeline [${id}]: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async addDocument(id: string, user: UserContext, dto: CreateDocumentDto) {
    try {
      const patient = await this.findOne(id, user);

      if (!dto.fileData || !dto.fileData.trim()) {
        // WHY: Never store fake placeholder URLs ('mock_file_url') for medical records.
        throw new AppException(
          ERROR_CODES.VALIDATION_FAILED,
          'Document file URL or content is required.',
          HttpStatus.BAD_REQUEST,
        );
      }

      return await this.prisma.patientDocument.create({
        data: {
          clinicId: patient.clinicId,
          patientId: patient.id,
          name: dto.name,
          mimeType: dto.mimeType,
          fileUrl: dto.fileData.trim(),
          fileSize: dto.fileSize || 0,
          metadata: dto.metadata || {},
        },
      });
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error adding document for patient [${id}]: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async removeDocument(id: string, docId: string, user: UserContext) {
    try {
      const patient = await this.findOne(id, user);

      const doc = await this.prisma.patientDocument.findUnique({
        where: { id: docId },
      });

      if (!doc || doc.patientId !== patient.id) {
        throw new NotFoundAppException(
          ERROR_CODES.PATIENT_DOCUMENT_NOT_FOUND,
          'Document not found in this patient vault.',
        );
      }

      await this.prisma.patientDocument.delete({
        where: { id: docId },
      });

      return { success: true, message: 'Document removed successfully.' };
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        `Error removing document [${docId}]: ${error.message}`,
        error.stack,
      );
      throw new AppException(
        ERROR_CODES.INTERNAL_SERVER_ERROR,
        error.message,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
