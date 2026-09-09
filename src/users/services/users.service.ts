import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateUserDto,
  InviteUserDto,
  UpdateDoctorProfileDto,
  UpdateStaffProfileDto,
} from '@clinic-management/validation';
import { UserContext, UserRole } from '@clinic-management/types';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async findAll(user: UserContext) {
    if (user.role === UserRole.SUPER_ADMIN) {
      return this.prisma.user.findMany({
        include: {
          clinics: {
            include: { clinic: true },
          },
          doctorProfile: true,
          staffProfile: true,
        },
      });
    }

    if (!user.clinicId) {
      throw new BadRequestException('Active clinic context is required.');
    }

    const clinicUsers = await this.prisma.clinicUser.findMany({
      where: { clinicId: user.clinicId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            isActive: true,
            createdAt: true,
          },
        },
      },
    });

    // Map to list users and their clinic role
    return Promise.all(
      clinicUsers.map(async (cu) => {
        const doctorProfile =
          cu.role === 'DOCTOR'
            ? await this.prisma.doctorProfile.findUnique({
                where: { userId: cu.userId },
              })
            : null;
        const staffProfile =
          cu.role === 'RECEPTIONIST' || cu.role === 'LAB_STAFF'
            ? await this.prisma.staffProfile.findUnique({
                where: { userId: cu.userId },
              })
            : null;

        return {
          id: cu.user.id,
          email: cu.user.email,
          firstName: cu.user.firstName,
          lastName: cu.user.lastName,
          isActive: cu.user.isActive,
          role: cu.role,
          doctorProfile,
          staffProfile,
          createdAt: cu.user.createdAt,
        };
      }),
    );
  }

  async createUser(user: UserContext, dto: CreateUserDto) {
    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only administrators can add team members directly.',
      );
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new ConflictException(
        'A user with this email address already exists.',
      );
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    const clinicId =
      user.role === UserRole.SUPER_ADMIN ? user.clinicId : user.clinicId;
    if (!clinicId) {
      throw new BadRequestException(
        'Cannot associate user without an active clinic context.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          isActive: true,
        },
      });

      await tx.clinicUser.create({
        data: {
          clinicId,
          userId: newUser.id,
          role: RoleMapper(dto.role),
        },
      });

      if (dto.role === UserRole.DOCTOR) {
        await tx.doctorProfile.create({
          data: {
            userId: newUser.id,
            clinicId,
            specialization: 'General Practice',
            registrationNumber: 'PENDING',
            consultationFee: 0,
            availability: [],
          },
        });
      }

      return {
        id: newUser.id,
        email: newUser.email,
        firstName: newUser.firstName,
        lastName: newUser.lastName,
        role: dto.role,
      };
    });
  }

  async inviteUser(user: UserContext, dto: InviteUserDto) {
    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only administrators can send workspace invitations.',
      );
    }

    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new BadRequestException(
        'Clinic context is required to invite users.',
      );
    }

    // Check if user is already in this clinic
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { clinics: true },
    });

    if (existingUser) {
      const isLinked = existingUser.clinics.some(
        (c) => c.clinicId === clinicId,
      );
      if (isLinked) {
        throw new ConflictException(
          'This user is already a member of your clinic.',
        );
      }
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 86400000); // 24 hours expiry

    await this.prisma.userInvitation.upsert({
      where: {
        clinicId_email: {
          clinicId,
          email: dto.email,
        },
      },
      update: {
        role: RoleMapper(dto.role),
        token,
        expiresAt,
        isUsed: false,
      },
      create: {
        clinicId,
        email: dto.email,
        role: RoleMapper(dto.role),
        token,
        expiresAt,
      },
    });

    console.log(
      `[USER INVITATION MOCK EMAIL] Token for ${dto.email} (Role: ${dto.role}): ${token}`,
    );

    return {
      success: true,
      message: 'Invitation generated successfully.',
      token,
      email: dto.email,
      role: dto.role,
    };
  }

  async updateUserRole(
    targetUserId: string,
    userContext: UserContext,
    newRole: UserRole,
  ) {
    if (
      userContext.role !== UserRole.SUPER_ADMIN &&
      userContext.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only administrators can change team roles.',
      );
    }

    const clinicId = userContext.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const targetClinicUser = await this.prisma.clinicUser.findUnique({
      where: {
        clinicId_userId: {
          clinicId,
          userId: targetUserId,
        },
      },
    });

    if (!targetClinicUser) {
      throw new NotFoundException('User not found in this clinic.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Update role in association
      await tx.clinicUser.update({
        where: {
          clinicId_userId: {
            clinicId,
            userId: targetUserId,
          },
        },
        data: {
          role: RoleMapper(newRole),
        },
      });

      // Create DoctorProfile if upgraded to doctor and none exists
      if (newRole === UserRole.DOCTOR) {
        const existingDoc = await tx.doctorProfile.findUnique({
          where: { userId: targetUserId },
        });
        if (!existingDoc) {
          await tx.doctorProfile.create({
            data: {
              userId: targetUserId,
              clinicId,
              specialization: 'General Practice',
              registrationNumber: 'PENDING',
              consultationFee: 0,
              availability: [],
            },
          });
        }
      }

      return { success: true, message: `User role updated to ${newRole}.` };
    });
  }

  async forceResetPassword(
    targetUserId: string,
    userContext: UserContext,
    newPassword: string,
  ) {
    if (
      userContext.role !== UserRole.SUPER_ADMIN &&
      userContext.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only administrators can override user passwords.',
      );
    }

    const clinicId = userContext.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    // Verify user belongs to same clinic
    const isMember = await this.prisma.clinicUser.findUnique({
      where: {
        clinicId_userId: {
          clinicId,
          userId: targetUserId,
        },
      },
    });

    if (!isMember) {
      throw new NotFoundException('User not found in your clinic.');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await this.prisma.user.update({
      where: { id: targetUserId },
      data: { passwordHash },
    });

    // Revoke their tokens to force re-authentication
    await this.prisma.refreshToken.updateMany({
      where: { userId: targetUserId },
      data: { isRevoked: true },
    });

    return { success: true, message: 'User password reset successfully.' };
  }

  async upsertDoctorProfile(
    targetUserId: string,
    userContext: UserContext,
    dto: UpdateDoctorProfileDto,
  ) {
    const clinicId = userContext.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    // Check permissions: doctors can update their own profile; admins can update any doctor's profile
    const isSelf = userContext.id === targetUserId;
    const isAdmin =
      userContext.role === UserRole.SUPER_ADMIN ||
      userContext.role === UserRole.CLINIC_ADMIN;

    if (!isSelf && !isAdmin) {
      throw new ForbiddenException(
        'You do not have permission to manage this doctor profile.',
      );
    }

    // Verify user exists and is a doctor in this clinic
    const clinicUser = await this.prisma.clinicUser.findUnique({
      where: {
        clinicId_userId: {
          clinicId,
          userId: targetUserId,
        },
      },
    });

    if (!clinicUser) {
      throw new ForbiddenException(
        'You do not have access to this user profile.',
      );
    }

    if (clinicUser.role !== 'DOCTOR') {
      throw new BadRequestException(
        'Target user is not registered as a Practitioner/Doctor in this clinic.',
      );
    }

    const profile = await this.prisma.doctorProfile.upsert({
      where: { userId: targetUserId },
      update: {
        specialization: dto.specialization,
        registrationNumber: dto.registrationNumber,
        consultationFee: dto.consultationFee,
        availability: dto.availability,
        schedule: dto.schedule,
        breaks: dto.breaks,
        leaves: dto.leaves,
      },
      create: {
        userId: targetUserId,
        clinicId,
        specialization: dto.specialization,
        registrationNumber: dto.registrationNumber,
        consultationFee: dto.consultationFee,
        availability: dto.availability,
        schedule: dto.schedule,
        breaks: dto.breaks,
        leaves: dto.leaves,
      },
    });

    return { success: true, profile };
  }

  async upsertStaffProfile(
    targetUserId: string,
    userContext: UserContext,
    dto: UpdateStaffProfileDto,
  ) {
    const clinicId = userContext.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const isSelf = userContext.id === targetUserId;
    const isAdmin =
      userContext.role === UserRole.SUPER_ADMIN ||
      userContext.role === UserRole.CLINIC_ADMIN;

    if (!isSelf && !isAdmin) {
      throw new ForbiddenException(
        'You do not have permission to manage this staff profile.',
      );
    }

    // Verify user exists and is staff in this clinic
    const clinicUser = await this.prisma.clinicUser.findUnique({
      where: {
        clinicId_userId: {
          clinicId,
          userId: targetUserId,
        },
      },
    });

    if (!clinicUser) {
      throw new ForbiddenException(
        'You do not have access to this user profile.',
      );
    }

    if (clinicUser.role !== 'RECEPTIONIST' && clinicUser.role !== 'LAB_STAFF') {
      throw new BadRequestException(
        'Target user is not registered as receptionist or lab staff.',
      );
    }

    const profile = await this.prisma.staffProfile.upsert({
      where: { userId: targetUserId },
      update: {
        department: dto.department,
        jobTitle: dto.jobTitle,
      },
      create: {
        userId: targetUserId,
        clinicId,
        department: dto.department,
        jobTitle: dto.jobTitle,
      },
    });

    return { success: true, profile };
  }
}

function RoleMapper(role: UserRole) {
  const mapping: Record<UserRole, any> = {
    [UserRole.SUPER_ADMIN]: 'SUPER_ADMIN',
    [UserRole.CLINIC_ADMIN]: 'CLINIC_ADMIN',
    [UserRole.DOCTOR]: 'DOCTOR',
    [UserRole.RECEPTIONIST]: 'RECEPTIONIST',
    [UserRole.LAB_STAFF]: 'LAB_STAFF',
    [UserRole.PATIENT]: 'PATIENT',
  };
  return mapping[role];
}
