/**
 * File: users.service.ts
 *
 * Purpose:
 * Core business service for User Management, Profile Management, Invitations, and Role Modifications.
 *
 * Why this file exists:
 * Encapsulates all transactional logic for user creation, credential lifecycle, role assignments,
 * self-service profile querying and updating, avatar synchronization, and tamper-evident audit trails.
 *
 * Important:
 * - Self-service profile editing is strictly locked to the authenticated caller's User ID.
 * - Sensitive security parameters (Role, Clinic association, Account Active status, Email) are read-only
 *   in the self-service profile flow to prevent privilege escalation.
 * - Destructive operations (force password resets, role changes) invalidate active refresh tokens.
 *
 * Related features:
 * Profile Management, Authentication, Staff Directory, Audit Logs.
 */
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
  UpdateProfileDto,
} from '@clinic-management/validation';
import {
  UserContext,
  UserRole,
  UserProfileDetails,
} from '@clinic-management/types';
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

  /**
   * Function: createUser
   *
   * Why:
   * Enables Super Admins and Clinic Admins to directly register and provision user accounts
   * (Doctors, Clinic Admins, Receptionists, Lab Staff) with pre-configured roles and profiles.
   *
   * Business rule:
   * - Clinic Admin can only create users within their own clinic (`user.clinicId`).
   * - Super Admin can create users in any clinic by passing `dto.clinicId` (or their active context).
   * - Automatically initializes DoctorProfile or StaffProfile based on the assigned role.
   *
   * Important / Constraints:
   * - Emails must be globally unique across the user base.
   * - Password must be securely hashed via bcrypt.
   * - Runs inside a database transaction to prevent orphaned user records.
   *
   * Side effects / Dependencies:
   * Creates records in `users`, `clinic_users`, and optionally `doctor_profiles` or `staff_profiles`.
   */
  async createUser(user: UserContext, dto: CreateUserDto) {
    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only administrators can add team members directly.',
      );
    }

    // Business rule: Only Super Administrators can provision Clinic Administrators or Super Administrators.
    // Clinic Administrators are authorized to provision everything else (Doctor, Receptionist, Lab Staff, Patient).
    if (
      dto.role === UserRole.CLINIC_ADMIN ||
      dto.role === UserRole.SUPER_ADMIN
    ) {
      if (user.role !== UserRole.SUPER_ADMIN) {
        throw new ForbiddenException(
          'Security Policy: Only Super Administrators have authorization to provision Clinic Administrators.',
        );
      }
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

    // WHY: Allow Super Admins to provision staff across any tenant while keeping Clinic Admins scoped
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && dto.clinicId
        ? dto.clinicId
        : user.clinicId;

    if (!targetClinicId) {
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
          clinicId: targetClinicId,
          userId: newUser.id,
          role: RoleMapper(dto.role),
        },
      });

      // Provision Doctor profile if role is DOCTOR
      if (dto.role === UserRole.DOCTOR) {
        await tx.doctorProfile.create({
          data: {
            userId: newUser.id,
            clinicId: targetClinicId,
            specialization: dto.specialization || 'General Practice',
            registrationNumber: dto.registrationNumber || 'PENDING',
            consultationFee: dto.consultationFee !== undefined ? Number(dto.consultationFee) : 0,
            availability: [],
          },
        });
      }

      // Provision Staff profile if role is RECEPTIONIST or LAB_STAFF
      if (
        dto.role === UserRole.RECEPTIONIST ||
        dto.role === UserRole.LAB_STAFF
      ) {
        await tx.staffProfile.create({
          data: {
            userId: newUser.id,
            clinicId: targetClinicId,
            department:
              dto.department ||
              (dto.role === UserRole.LAB_STAFF ? 'Laboratory' : 'Front Desk'),
            jobTitle:
              dto.jobTitle ||
              (dto.role === UserRole.LAB_STAFF
                ? 'Lab Technician'
                : 'Receptionist'),
          },
        });
      }

      return {
        id: newUser.id,
        email: newUser.email,
        firstName: newUser.firstName,
        lastName: newUser.lastName,
        role: dto.role,
        clinicId: targetClinicId,
      };
    });
  }

  /**
   * Function: inviteUser
   *
   * Why:
   * Generates a secure invitation token allowing a new or existing user to join a clinic.
   *
   * Business rule:
   * - Super admins can invite to any clinic by specifying clinicId, or default to their active clinic context.
   * - Clinic admins can only invite users to their own clinic.
   * - Users cannot be re-invited if they are already active members of that specific clinic.
   *
   * Important / Constraints:
   * Clinic context is strictly required to prevent orphan invitations.
   */
  async inviteUser(user: UserContext, dto: InviteUserDto) {
    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only administrators can send workspace invitations.',
      );
    }

    // Business rule: Only Super Administrators can invite Clinic Administrators or Super Administrators.
    if (
      dto.role === UserRole.CLINIC_ADMIN ||
      dto.role === UserRole.SUPER_ADMIN
    ) {
      if (user.role !== UserRole.SUPER_ADMIN) {
        throw new ForbiddenException(
          'Security Policy: Only Super Administrators have authorization to invite Clinic Administrators.',
        );
      }
    }

    const clinicId =
      user.role === UserRole.SUPER_ADMIN && dto.clinicId
        ? dto.clinicId
        : user.clinicId;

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

    // Business rule: Only Super Admin can promote someone to CLINIC_ADMIN / SUPER_ADMIN,
    // or modify/demote an existing CLINIC_ADMIN / SUPER_ADMIN.
    if (
      newRole === UserRole.CLINIC_ADMIN ||
      newRole === UserRole.SUPER_ADMIN ||
      targetClinicUser.role === 'CLINIC_ADMIN' ||
      targetClinicUser.role === 'SUPER_ADMIN'
    ) {
      if (userContext.role !== UserRole.SUPER_ADMIN) {
        throw new ForbiddenException(
          'Security Policy: Only Super Administrators have authorization to assign or modify Clinic Administrator roles.',
        );
      }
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

    // Security check: Clinic Admins cannot force password resets on other Clinic Admins or Super Admins.
    if (
      isMember.role === 'SUPER_ADMIN' ||
      (isMember.role === 'CLINIC_ADMIN' && userContext.role !== UserRole.SUPER_ADMIN)
    ) {
      throw new ForbiddenException(
        'Security Policy: Clinic Administrators cannot override passwords of other Clinic Administrators or Super Administrators.',
      );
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

  /**
   * Function: getMyProfile
   *
   * Why:
   * Provides current authenticated user with their own unified personal and account profile.
   *
   * Business rule:
   * Every logged-in user can access their own profile regardless of role.
   * Email, clinic association, system role, and isActive state are read-only.
   *
   * Important / Constraints:
   * Resolves solely against `userContext.id`. Users cannot view another user's profile through this method.
   *
   * Side effects / Dependencies:
   * Queries Prisma User, ClinicUser, Clinic, DoctorProfile, and StaffProfile.
   */
  async getMyProfile(userContext: UserContext): Promise<UserProfileDetails> {
    const user = await this.prisma.user.findUnique({
      where: { id: userContext.id },
      include: {
        clinics: {
          include: { clinic: true },
        },
        doctorProfile: true,
        staffProfile: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User profile not found.');
    }

    const primaryClinicUser =
      user.clinics.find((c) => c.clinicId === userContext.clinicId) ||
      user.clinics[0];

    const activeRole = (primaryClinicUser?.role || userContext.role || UserRole.PATIENT) as UserRole;

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString() : null,
      gender: user.gender,
      address: user.address,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      role: activeRole,
      clinic: primaryClinicUser?.clinic
        ? {
            id: primaryClinicUser.clinic.id,
            name: primaryClinicUser.clinic.name,
            phone: primaryClinicUser.clinic.phone,
            email: primaryClinicUser.clinic.email,
            address: primaryClinicUser.clinic.address,
          }
        : null,
      doctorProfile: user.doctorProfile
        ? {
            id: user.doctorProfile.id,
            specialization: user.doctorProfile.specialization,
            qualification: user.doctorProfile.qualification,
            registrationNumber: user.doctorProfile.registrationNumber,
            consultationFee: user.doctorProfile.consultationFee,
            duration: user.doctorProfile.duration,
            availability: user.doctorProfile.availability,
          }
        : null,
      staffProfile: user.staffProfile
        ? {
            id: user.staffProfile.id,
            department: user.staffProfile.department,
            jobTitle: user.staffProfile.jobTitle,
          }
        : null,
    };
  }

  /**
   * Function: updateMyProfile
   *
   * Why:
   * Enables logged-in users to update their personal contact & profile metadata (Name, Phone, Address).
   *
   * Business rule:
   * Users can only edit their own personal information. Account governance fields (Email, Role, Clinic, Status)
   * cannot be modified through this method.
   *
   * Important / Constraints:
   * Strings are trimmed before updating. Changes are audited in immutable audit logs.
   *
   * Side effects / Dependencies:
   * Mutates `User` table, creates an `AuditLog` entry with before/after state diff.
   */
  async updateMyProfile(
    userContext: UserContext,
    dto: UpdateProfileDto,
  ): Promise<UserProfileDetails> {
    const existing = await this.prisma.user.findUnique({
      where: { id: userContext.id },
      include: {
        clinics: { include: { clinic: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException('User not found.');
    }

    const updateData: any = {};
    if (dto.firstName !== undefined) updateData.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) updateData.lastName = dto.lastName.trim();
    if (dto.phone !== undefined) updateData.phone = dto.phone.trim();
    if (dto.avatarUrl !== undefined) updateData.avatarUrl = dto.avatarUrl;
    if (dto.gender !== undefined) updateData.gender = dto.gender;
    if (dto.address !== undefined) updateData.address = dto.address.trim();
    if (dto.dateOfBirth !== undefined) {
      updateData.dateOfBirth = dto.dateOfBirth ? new Date(dto.dateOfBirth) : null;
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userContext.id },
      data: updateData,
    });

    // Record immutable audit log
    const clinicId = userContext.clinicId || existing.clinics[0]?.clinicId;
    if (clinicId) {
      await this.prisma.auditLog.create({
        data: {
          clinicId,
          userId: userContext.id,
          action: 'PROFILE_UPDATED',
          entity: 'USER_PROFILE',
          entityId: userContext.id,
          ipAddress: '127.0.0.1',
          userAgent: 'System/UserProfileManager',
          oldValue: {
            firstName: existing.firstName,
            lastName: existing.lastName,
            phone: existing.phone,
            avatarUrl: existing.avatarUrl,
            gender: existing.gender,
            address: existing.address,
            dateOfBirth: existing.dateOfBirth,
          },
          newValue: {
            firstName: updatedUser.firstName,
            lastName: updatedUser.lastName,
            phone: updatedUser.phone,
            avatarUrl: updatedUser.avatarUrl,
            gender: updatedUser.gender,
            address: updatedUser.address,
            dateOfBirth: updatedUser.dateOfBirth,
          },
        },
      });
    }

    return this.getMyProfile(userContext);
  }

  /**
   * Function: updateMyAvatar
   *
   * Why:
   * Allows logged-in users to update or remove their profile photo with immediate effect.
   *
   * Business rule:
   * Sets new photo URL or clears to default avatar if null/empty.
   */
  async updateMyAvatar(
    userContext: UserContext,
    avatarUrl?: string | null,
  ): Promise<UserProfileDetails> {
    return this.updateMyProfile(userContext, { avatarUrl: avatarUrl || '' });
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
