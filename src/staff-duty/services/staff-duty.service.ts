/**
 * File: staff-duty.service.ts
 *
 * Purpose:
 * Core business service managing real-time hospital staff duty statuses,
 * emergency team rapid dispatch, and support staff task assignment.
 *
 * Why this file exists:
 * Solves the critical hospital coordination challenge (analogous to Infield 7):
 * In emergency trauma (ESI 1/2) and daily operations, hospital administrators
 * and ER physicians must instantly know which staff is on-duty, available,
 * and nearest to dispatch, as well as delegate auxiliary tasks (bed cleaning, patient transport).
 *
 * Important:
 * - Scoped strictly to the caller's active clinic tenant context.
 * - Emergency dispatch automatically notifies active staff and logs high-priority tasks.
 *
 * Related features:
 * Emergency Triage, IPD Wards, Nursing Handover, In-app Notifications.
 */
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { UserContext, UserRole } from '@clinic-management/types';

export interface UpdateDutyStatusDto {
  status: 'AVAILABLE' | 'IN_PROCEDURE' | 'ON_BREAK' | 'OFF_DUTY' | 'ON_CALL';
  department?: string;
  station?: string;
  phone?: string;
  notes?: string;
}

export interface EmergencyDispatchDto {
  encounterId?: string;
  bedNumber?: string;
  emergencyCode:
    'CODE_BLUE' | 'CODE_RED' | 'TRAUMA_CRASH' | 'RAPID_RESPONSE' | 'DISPATCH';
  chiefComplaint?: string;
  doctorId?: string;
  nurseId?: string;
  location?: string;
  notes?: string;
  notifyAllOnDuty?: boolean;
}

export interface CreateStaffTaskDto {
  title: string;
  description?: string;
  category:
    | 'EMERGENCY_DISPATCH'
    | 'PATIENT_TRANSPORT'
    | 'BED_CLEANING'
    | 'LAB_SAMPLE_COLLECTION'
    | 'PHARMACY_DELIVERY';
  priority?: 'CRITICAL' | 'URGENT' | 'ROUTINE';
  location?: string;
  assignedToId?: string;
  referenceId?: string;
}

@Injectable()
export class StaffDutyService {
  constructor(private prisma: PrismaService) {}

  /**
   * Function: getAllStaffDutyStatuses
   *
   * Why:
   * Retrieves the live duty board for a clinic, returning each active staff member,
   * their role, department, current presence state, and active station.
   *
   * Business rule:
   * Scoped to target clinic. Defaults missing duty records to 'OFF_DUTY'.
   */
  async getAllStaffDutyStatuses(
    user: UserContext,
    filters?: {
      department?: string;
      status?: string;
      role?: string;
      clinicId?: string;
    },
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && filters?.clinicId
        ? filters.clinicId
        : user.clinicId;

    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    // 1. Fetch clinic users
    const clinicUsers = await this.prisma.clinicUser.findMany({
      where: {
        clinicId: targetClinicId,
        role: { in: ['CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'LAB_STAFF'] },
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            avatarUrl: true,
            isActive: true,
            doctorProfile: {
              select: {
                specialization: true,
              },
            },
            staffProfile: {
              select: {
                department: true,
                jobTitle: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // 2. Fetch existing duty status records
    const dutyRecords = await this.prisma.staffDutyStatus.findMany({
      where: { clinicId: targetClinicId },
    });
    const dutyMap = new Map(dutyRecords.map((d) => [d.userId, d]));

    // 3. Map into unified duty board representation
    const result = clinicUsers.map((cu) => {
      const u = cu.user;
      const duty = dutyMap.get(u.id);

      const defaultDept =
        duty?.department ||
        u.staffProfile?.department ||
        (cu.role === 'DOCTOR' ? 'Clinical OPD' : 'General');

      return {
        userId: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        phone: duty?.phone || u.phone,
        role: cu.role,
        specialization: u.doctorProfile?.specialization || null,
        jobTitle: u.staffProfile?.jobTitle || null,
        status: duty?.status || 'OFF_DUTY',
        department: defaultDept,
        station: duty?.station || 'Unassigned',
        notes: duty?.notes || null,
        lastActive: duty?.lastActive || duty?.updatedAt || null,
      };
    });

    // Apply in-memory filters
    return result.filter((item) => {
      if (
        filters?.status &&
        filters.status !== 'ALL' &&
        item.status !== filters.status
      ) {
        return false;
      }
      if (
        filters?.department &&
        filters.department !== 'ALL' &&
        item.department !== filters.department
      ) {
        return false;
      }
      if (
        filters?.role &&
        filters.role !== 'ALL' &&
        item.role !== filters.role
      ) {
        return false;
      }
      return true;
    });
  }

  /**
   * Function: updateMyDutyStatus
   *
   * Why:
   * Enables any authenticated healthcare worker (doctor, nurse, technician, ward boy)
   * to toggle their live duty status (Available, In Procedure, On Break, Off Duty)
   * from the web header or mobile app.
   */
  async updateMyDutyStatus(
    user: UserContext,
    dto: UpdateDutyStatusDto,
    clinicIdParam?: string,
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicIdParam
        ? clinicIdParam
        : user.clinicId;

    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    return this.prisma.staffDutyStatus.upsert({
      where: {
        clinicId_userId: {
          clinicId: targetClinicId,
          userId: user.id,
        },
      },
      update: {
        status: dto.status,
        department: dto.department,
        station: dto.station,
        phone: dto.phone,
        notes: dto.notes,
        lastActive: new Date(),
      },
      create: {
        clinicId: targetClinicId,
        userId: user.id,
        status: dto.status,
        department: dto.department,
        station: dto.station,
        phone: dto.phone,
        notes: dto.notes,
        lastActive: new Date(),
      },
    });
  }

  /**
   * Function: getEmergencyAvailableStaff
   *
   * Why:
   * Returns staff members who are marked AVAILABLE or ON_CALL for immediate emergency crash cart triage.
   *
   * Business rule:
   * Filtered exclusively to AVAILABLE and ON_CALL staff in the active clinic.
   */
  async getEmergencyAvailableStaff(user: UserContext, clinicIdParam?: string) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicIdParam
        ? clinicIdParam
        : user.clinicId;

    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const all = await this.getAllStaffDutyStatuses(user, {
      clinicId: targetClinicId,
    });

    return {
      availableDoctors: all.filter(
        (s) =>
          (s.role === 'DOCTOR' || s.role === 'CLINIC_ADMIN') &&
          (s.status === 'AVAILABLE' || s.status === 'ON_CALL'),
      ),
      availableNursesAndStaff: all.filter(
        (s) =>
          s.role !== 'DOCTOR' &&
          (s.status === 'AVAILABLE' || s.status === 'ON_CALL'),
      ),
      totalAvailable: all.filter(
        (s) => s.status === 'AVAILABLE' || s.status === 'ON_CALL',
      ).length,
    };
  }

  /**
   * Function: dispatchEmergencyTeam
   *
   * Why:
   * Executes 1-click Code Blue / Emergency Team Dispatch:
   * Creates critical staff tasks, notifies on-duty clinicians, and binds team to encounter.
   */
  async dispatchEmergencyTeam(
    user: UserContext,
    dto: EmergencyDispatchDto,
    clinicIdParam?: string,
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicIdParam
        ? clinicIdParam
        : user.clinicId;

    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const taskNumber = `DISPATCH-${Date.now().toString().slice(-6)}`;

    // 1. Create a Critical Emergency Task
    const task = await this.prisma.staffTask.create({
      data: {
        clinicId: targetClinicId,
        taskNumber,
        title: `EMERGENCY ALERT: ${dto.emergencyCode.replace(/_/g, ' ')}`,
        description:
          dto.notes ||
          `Emergency response triggered at ${dto.bedNumber || dto.location || 'Emergency Bay'}`,
        category: 'EMERGENCY_DISPATCH',
        priority: 'CRITICAL',
        status: 'IN_PROGRESS',
        location: dto.bedNumber || dto.location || 'ER Crash Bay',
        assignedToId: dto.doctorId || dto.nurseId || null,
        createdById: user.id,
        referenceId: dto.encounterId || null,
      },
    });

    // 2. If encounterId provided, update EmergencyEncounter assigned doctor/nurse
    if (dto.encounterId) {
      await this.prisma.emergencyEncounter.updateMany({
        where: { id: dto.encounterId, clinicId: targetClinicId },
        data: {
          doctorId: dto.doctorId || undefined,
          nurseId: dto.nurseId || undefined,
        },
      });
    }

    // 3. Generate In-App Emergency Broadcast Notifications
    const recipientIds: string[] = [];
    if (dto.doctorId) recipientIds.push(dto.doctorId);
    if (dto.nurseId) recipientIds.push(dto.nurseId);

    if (dto.notifyAllOnDuty) {
      const activeStaff = await this.prisma.staffDutyStatus.findMany({
        where: {
          clinicId: targetClinicId,
          status: { in: ['AVAILABLE', 'ON_CALL'] },
        },
        select: { userId: true },
      });
      activeStaff.forEach((s) => {
        if (!recipientIds.includes(s.userId)) recipientIds.push(s.userId);
      });
    }

    // Create notifications for all recipients
    for (const rId of recipientIds) {
      await this.prisma.notification.create({
        data: {
          clinicId: targetClinicId,
          recipientUserId: rId,
          channel: 'IN_APP',
          eventType: 'EMERGENCY_CODE_ALERT',
          title: `🚨 ${dto.emergencyCode.replace(/_/g, ' ')} - IMMEDIATE DISPATCH`,
          message: `Location: ${dto.bedNumber || dto.location || 'ER Bay'}. Action required immediately.`,
          metadata: {
            taskId: task.id,
            encounterId: dto.encounterId,
            bedNumber: dto.bedNumber,
            code: dto.emergencyCode,
          },
        },
      });
    }

    return {
      success: true,
      taskId: task.id,
      taskNumber: task.taskNumber,
      dispatchedRecipientsCount: recipientIds.length,
      message: `Emergency response team dispatched for ${dto.emergencyCode}.`,
    };
  }

  /**
   * Function: getAllTasks
   *
   * Why:
   * Retrieves support tasks (bed cleaning, patient transfers, pharmacy deliveries)
   * for clinic coordination.
   */
  async getAllTasks(
    user: UserContext,
    filters?: {
      status?: string;
      category?: string;
      priority?: string;
      clinicId?: string;
    },
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && filters?.clinicId
        ? filters.clinicId
        : user.clinicId;

    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const where: any = { clinicId: targetClinicId };
    if (filters?.status && filters.status !== 'ALL')
      where.status = filters.status;
    if (filters?.category && filters.category !== 'ALL')
      where.category = filters.category;
    if (filters?.priority && filters.priority !== 'ALL')
      where.priority = filters.priority;

    return this.prisma.staffTask.findMany({
      where,
      include: {
        assignedTo: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /**
   * Function: createTask
   *
   * Why:
   * Dispatches an auxiliary task (bed sanitization, transport, sample delivery)
   * to a specific support staff member or queue.
   */
  async createTask(
    user: UserContext,
    dto: CreateStaffTaskDto,
    clinicIdParam?: string,
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicIdParam
        ? clinicIdParam
        : user.clinicId;

    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const taskNumber = `TASK-${Date.now().toString().slice(-6)}`;

    return this.prisma.staffTask.create({
      data: {
        clinicId: targetClinicId,
        taskNumber,
        title: dto.title,
        description: dto.description,
        category: dto.category,
        priority: dto.priority || 'ROUTINE',
        status: 'PENDING',
        location: dto.location,
        assignedToId: dto.assignedToId || null,
        createdById: user.id,
        referenceId: dto.referenceId || null,
      },
      include: {
        assignedTo: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });
  }

  /**
   * Function: updateTaskStatus
   *
   * Why:
   * Updates task workflow (Accepted, In Progress, Completed, Cancelled).
   */
  async updateTaskStatus(
    taskId: string,
    user: UserContext,
    status: 'ACCEPTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED',
  ) {
    const task = await this.prisma.staffTask.findUnique({
      where: { id: taskId },
    });

    if (!task) {
      throw new NotFoundException('Task not found.');
    }

    if (user.role !== UserRole.SUPER_ADMIN && task.clinicId !== user.clinicId) {
      throw new BadRequestException('Forbidden task access.');
    }

    return this.prisma.staffTask.update({
      where: { id: taskId },
      data: {
        status,
        completedAt: status === 'COMPLETED' ? new Date() : undefined,
      },
    });
  }
}
