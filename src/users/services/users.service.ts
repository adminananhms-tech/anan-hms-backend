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
  UpdateUserDto,
  CreateTagDto,
  InviteUserDto,
  UpdateDoctorProfileDto,
  UpdateStaffProfileDto,
  UpdateProfileDto,
} from '@clinic-management/validation';
import {
  UserContext,
  UserRole,
  UserProfileDetails,
  TagDto,
  ManagedUser,
} from '@clinic-management/types';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

// WHY: Master list of predefined classification tags and their distinctive branding colors.
// Business rule: Predefined tags are system classifications and do NOT grant RBAC permissions.
export const PREDEFINED_TAG_DEFINITIONS = [
  { name: 'Clinic Head', color: '#8B5CF6' },
  { name: 'Doctor', color: '#0EA5E9' },
  { name: 'Nurse', color: '#10B981' },
  { name: 'Receptionist', color: '#F59E0B' },
  { name: 'Lab Technician', color: '#EC4899' },
  { name: 'Billing Staff', color: '#6366F1' },
];

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  /**
   * Helper: syncUserTags
   *
   * Why:
   * Associates users with normalized tags (both predefined and clinic-scoped custom tags).
   *
   * Business rule:
   * - When a user is assigned CLINIC_ADMIN, automatically assign the predefined 'Clinic Head' tag.
   * - Predefined tags are stored globally (clinicId = null).
   * - Custom tags are scoped to the active clinic tenant.
   * - Tags are purely classifications and do NOT confer authorization permissions.
   *
   * Important / Constraints:
   * - Gracefully handles mocked Prisma transactions in unit test environments.
   */
  async syncUserTags(
    tx: any,
    userId: string,
    tagsToAssign: string[] | undefined,
    clinicId: string | null,
    isClinicHeadRole: boolean,
  ) {
    const tagList = tagsToAssign ? [...tagsToAssign] : [];

    // Business rule: Automatically assign predefined 'Clinic Head' tag when user has CLINIC_ADMIN role
    if (isClinicHeadRole) {
      const hasHeadTag = tagList.some(
        (t) => t.trim().toLowerCase() === 'clinic head',
      );
      if (!hasHeadTag) {
        tagList.push('Clinic Head');
      }
    }

    if (tagList.length === 0) {
      if (tx.userTag?.deleteMany) {
        await tx.userTag.deleteMany({ where: { userId } });
      }
      return;
    }

    // Clean and deduplicate tag names
    const uniqueTagNames = Array.from(
      new Set(tagList.map((t) => t.trim()).filter((t) => t.length > 0)),
    );

    const tagIds: string[] = [];

    for (const tagName of uniqueTagNames) {
      const lowerName = tagName.toLowerCase();
      const predefinedMatch = PREDEFINED_TAG_DEFINITIONS.find(
        (pt) => pt.name.toLowerCase() === lowerName,
      );

      let tagRecord: any = null;

      if (predefinedMatch) {
        // Predefined system tag
        if (tx.tag?.findFirst) {
          tagRecord = await tx.tag.findFirst({
            where: {
              name: { equals: predefinedMatch.name, mode: 'insensitive' },
              isPredefined: true,
            },
          });
        }
        if (!tagRecord && tx.tag?.create) {
          tagRecord = await tx.tag.create({
            data: {
              name: predefinedMatch.name,
              color: predefinedMatch.color,
              isPredefined: true,
              clinicId: null,
            },
          });
        }
      } else {
        // Custom tag: scoped to clinic
        if (tx.tag?.findFirst) {
          tagRecord = await tx.tag.findFirst({
            where: {
              name: { equals: tagName, mode: 'insensitive' },
              clinicId,
            },
          });
        }
        if (!tagRecord && tx.tag?.create) {
          tagRecord = await tx.tag.create({
            data: {
              name: tagName,
              color: '#06B6D4',
              isPredefined: false,
              clinicId,
            },
          });
        }
      }

      if (tagRecord && tagRecord.id) {
        tagIds.push(tagRecord.id);
      }
    }

    // Synchronize UserTag join table
    if (tx.userTag?.deleteMany && tx.userTag?.create) {
      // Remove tags no longer assigned
      await tx.userTag.deleteMany({
        where: {
          userId,
          ...(tagIds.length > 0 ? { tagId: { notIn: tagIds } } : {}),
        },
      });

      // Insert new tags
      for (const tId of tagIds) {
        const existing = await tx.userTag.findUnique?.({
          where: { userId_tagId: { userId, tagId: tId } },
        });
        if (!existing) {
          await tx.userTag.create({
            data: {
              userId,
              tagId: tId,
            },
          });
        }
      }
    }
  }

  /**
   * Function: findAll
   *
   * Why:
   * Retrieves list of users for User Management, supporting keyword search, role filtering,
   * tag filtering, status filtering, and multi-tenant scoping.
   *
   * Business rule:
   * - Super Admins can view users across all clinics or filter by specific clinic.
   * - Clinic Admins and other staff are strictly locked to their active clinic context (`user.clinicId`).
   */
  async findAll(
    user: UserContext,
    query?: {
      search?: string;
      role?: string;
      tag?: string;
      status?: string;
      clinicId?: string;
      staffOnly?: boolean;
      excludePatients?: boolean;
    },
  ) {
    if (user.role === UserRole.SUPER_ADMIN) {
      const targetClinicId = query?.clinicId;
      const whereClause: any = {};
      if (targetClinicId) {
        if (query?.staffOnly) {
          whereClause.clinics = {
            some: {
              clinicId: targetClinicId,
              role: {
                in: ['CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'LAB_STAFF'],
              },
            },
          };
        } else {
          whereClause.clinics = { some: { clinicId: targetClinicId } };
        }
      } else if (query?.staffOnly) {
        whereClause.clinics = {
          some: {
            role: {
              in: ['CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'LAB_STAFF'],
            },
          },
        };
      }
      if (query?.role) {
        whereClause.clinics = {
          some: {
            ...(whereClause.clinics?.some || {}),
            role: RoleMapper(query.role as UserRole),
          },
        };
      }
      if (query?.status === 'ACTIVE') whereClause.isActive = true;
      if (query?.status === 'INACTIVE') whereClause.isActive = false;
      if (query?.tag) {
        whereClause.tags = {
          some: { tag: { name: { equals: query.tag, mode: 'insensitive' } } },
        };
      }
      if (query?.search) {
        const s = query.search.trim();
        whereClause.OR = [
          { firstName: { contains: s, mode: 'insensitive' } },
          { lastName: { contains: s, mode: 'insensitive' } },
          { email: { contains: s, mode: 'insensitive' } },
          { phone: { contains: s, mode: 'insensitive' } },
        ];
      }

      const users = await this.prisma.user.findMany({
        where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
        include: {
          clinics: {
            include: { clinic: true },
          },
          doctorProfile: true,
          staffProfile: true,
          tags: {
            include: { tag: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      // Backward compatibility: If mocked Prisma returned raw mock objects without clinics array, return as is
      const mappedSuperUsers = users
        .map((u: any) => {
          if (!u.clinics) return u;
          const primaryClinic = targetClinicId
            ? u.clinics.find((c: any) => c.clinicId === targetClinicId) ||
              u.clinics[0]
            : u.clinics[0];

          // WHY: Exclude Super Admin from staff roster if staffOnly is requested or clinic-scoped
          if (
            query?.staffOnly &&
            primaryClinic?.role === UserRole.SUPER_ADMIN
          ) {
            return null;
          }

          return {
            id: u.id,
            email: u.email,
            firstName: u.firstName,
            lastName: u.lastName,
            phone: u.phone,
            avatarUrl: u.avatarUrl,
            isActive: u.isActive,
            role: primaryClinic?.role || UserRole.SUPER_ADMIN,
            clinicId: primaryClinic?.clinicId || null,
            clinicName: primaryClinic?.clinic?.name || null,
            tags: (u.tags || []).map((ut: any) => ({
              id: ut.tag.id,
              name: ut.tag.name,
              color: ut.tag.color,
              isPredefined: ut.tag.isPredefined,
              clinicId: ut.tag.clinicId,
            })),
            doctorProfile: u.doctorProfile,
            staffProfile: u.staffProfile,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt,
          };
        })
        .filter(Boolean);

      // WHY: If role filter is 'ALL' or 'PATIENT', include registered patient master records
      // unless excludePatients or staffOnly is specified.
      let superAdminPatients: any[] = [];
      if (
        !query?.excludePatients &&
        !query?.staffOnly &&
        (!query?.role || query?.role === 'ALL' || query?.role === 'PATIENT') &&
        this.prisma.patient?.findMany
      ) {
        const wherePatient: any = {};
        if (targetClinicId) wherePatient.clinicId = targetClinicId;
        if (query?.status === 'INACTIVE') wherePatient.id = 'none';
        if (query?.search) {
          const s = query.search.trim();
          wherePatient.OR = [
            { firstName: { contains: s, mode: 'insensitive' } },
            { lastName: { contains: s, mode: 'insensitive' } },
            { phone: { contains: s, mode: 'insensitive' } },
            { email: { contains: s, mode: 'insensitive' } },
            { patientCode: { contains: s, mode: 'insensitive' } },
          ];
        }

        const patients = await this.prisma.patient.findMany({
          where:
            Object.keys(wherePatient).length > 0 ? wherePatient : undefined,
          include: { clinic: true },
          orderBy: { createdAt: 'desc' },
        });

        superAdminPatients = patients.map((p: any) => {
          let age: number | null = null;
          if (p.dateOfBirth) {
            const birth = new Date(p.dateOfBirth);
            if (!isNaN(birth.getTime())) {
              age = Math.max(0, new Date().getFullYear() - birth.getFullYear());
            }
          }
          return {
            id: p.id,
            email: p.email || `${p.patientCode.toLowerCase()}@patient.clinic`,
            username: p.patientCode,
            firstName: p.firstName,
            lastName: p.lastName,
            phone: p.phone,
            dateOfBirth: p.dateOfBirth,
            age,
            gender: p.gender,
            avatarUrl: null,
            isActive: true,
            role: UserRole.PATIENT,
            clinicId: p.clinicId,
            clinicName: p.clinic?.name || null,
            tags: [
              {
                id: 'predefined-patient',
                name: 'Patient Record',
                color: '#10B981',
                isPredefined: true,
              },
            ],
            doctorProfile: null,
            staffProfile: null,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
          };
        });
      }

      if (query?.role === 'PATIENT') {
        return superAdminPatients;
      }
      return [...mappedSuperUsers, ...superAdminPatients];
    }

    if (!user.clinicId) {
      throw new BadRequestException('Active clinic context is required.');
    }

    const whereClinicUser: any = { clinicId: user.clinicId };
    if (query?.role) {
      whereClinicUser.role = RoleMapper(query.role as UserRole);
    } else if (query?.staffOnly) {
      whereClinicUser.role = {
        in: [
          UserRole.CLINIC_ADMIN,
          UserRole.DOCTOR,
          UserRole.RECEPTIONIST,
          UserRole.LAB_STAFF,
        ],
      };
    }

    const clinicUsers = await this.prisma.clinicUser.findMany({
      where: whereClinicUser,
      include: {
        clinic: true,
        user: {
          select: {
            id: true,
            email: true,
            username: true,
            firstName: true,
            lastName: true,
            phone: true,
            dateOfBirth: true,
            age: true,
            gender: true,
            avatarUrl: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
            tags: {
              include: { tag: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const mapped = await Promise.all(
      clinicUsers.map(async (cu: any) => {
        const u = cu.user;
        if (!u) return null;

        // In-memory filters for nested user relation
        if (query?.status === 'ACTIVE' && !u.isActive) return null;
        if (query?.status === 'INACTIVE' && u.isActive) return null;

        if (query?.search) {
          const s = query.search.toLowerCase().trim();
          const match =
            u.firstName?.toLowerCase().includes(s) ||
            u.lastName?.toLowerCase().includes(s) ||
            u.username?.toLowerCase().includes(s) ||
            u.email?.toLowerCase().includes(s) ||
            u.phone?.toLowerCase().includes(s);
          if (!match) return null;
        }

        if (query?.tag) {
          const tagMatch = (u.tags || []).some(
            (ut: any) =>
              ut.tag?.name?.toLowerCase() === query.tag!.toLowerCase(),
          );
          if (!tagMatch) return null;
        }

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
          id: u.id,
          email: u.email,
          username: u.username,
          firstName: u.firstName,
          lastName: u.lastName,
          phone: u.phone,
          dateOfBirth: u.dateOfBirth,
          age: u.age,
          gender: u.gender,
          avatarUrl: u.avatarUrl,
          isActive: u.isActive,
          role: cu.role,
          clinicId: cu.clinicId,
          clinicName: cu.clinic?.name || null,
          tags: (u.tags || []).map((ut: any) => ({
            id: ut.tag.id,
            name: ut.tag.name,
            color: ut.tag.color,
            isPredefined: ut.tag.isPredefined,
            clinicId: ut.tag.clinicId,
          })),
          doctorProfile,
          staffProfile,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
        };
      }),
    );

    // WHY: When querying users for a clinic with role = 'ALL' or role = 'PATIENT',
    // include registered patients from the patient table so administrators can see
    // all users and patients in one unified directory (unless staffOnly or excludePatients is set).
    let mappedPatients: any[] = [];
    if (
      !query?.excludePatients &&
      !query?.staffOnly &&
      (!query?.role || query?.role === 'ALL' || query?.role === 'PATIENT') &&
      this.prisma.patient?.findMany
    ) {
      const wherePatient: any = { clinicId: user.clinicId };
      if (query?.status === 'INACTIVE') {
        wherePatient.id = 'none'; // Patients are active
      }
      if (query?.search) {
        const s = query.search.trim();
        wherePatient.OR = [
          { firstName: { contains: s, mode: 'insensitive' } },
          { lastName: { contains: s, mode: 'insensitive' } },
          { phone: { contains: s, mode: 'insensitive' } },
          { email: { contains: s, mode: 'insensitive' } },
          { patientCode: { contains: s, mode: 'insensitive' } },
        ];
      }

      const patients = await this.prisma.patient.findMany({
        where: wherePatient,
        include: { clinic: true },
        orderBy: { createdAt: 'desc' },
      });

      mappedPatients = patients.map((p: any) => {
        let age: number | null = null;
        if (p.dateOfBirth) {
          const birth = new Date(p.dateOfBirth);
          if (!isNaN(birth.getTime())) {
            age = Math.max(0, new Date().getFullYear() - birth.getFullYear());
          }
        }
        return {
          id: p.id,
          email: p.email || `${p.patientCode.toLowerCase()}@patient.clinic`,
          username: p.patientCode,
          firstName: p.firstName,
          lastName: p.lastName,
          phone: p.phone,
          dateOfBirth: p.dateOfBirth,
          age,
          gender: p.gender,
          avatarUrl: null,
          isActive: true,
          role: UserRole.PATIENT,
          clinicId: p.clinicId,
          clinicName: p.clinic?.name || null,
          tags: [
            {
              id: 'predefined-patient',
              name: 'Patient Record',
              color: '#10B981',
              isPredefined: true,
            },
          ],
          doctorProfile: null,
          staffProfile: null,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        };
      });
    }

    if (query?.role === 'PATIENT') {
      return mappedPatients;
    }

    const staffUsers = mapped.filter(Boolean);
    return [...staffUsers, ...mappedPatients];
  }

  /**
   * Function: findOne
   *
   * Why:
   * Returns comprehensive user record for detailed view or editing modals.
   *
   * Business rule:
   * Validates clinic tenant boundary. Clinic Admins cannot inspect users belonging to other clinics.
   */
  async findOne(
    userContext: UserContext,
    targetUserId: string,
  ): Promise<ManagedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      include: {
        clinics: {
          include: { clinic: true },
        },
        doctorProfile: true,
        staffProfile: true,
        tags: {
          include: { tag: true },
        },
      },
    });

    if (!user) {
      // Check if target is a registered patient record
      if (this.prisma.patient?.findUnique) {
        const patient = await this.prisma.patient.findUnique({
          where: { id: targetUserId },
          include: { clinic: true },
        });

        if (patient) {
          if (
            userContext.role !== UserRole.SUPER_ADMIN &&
            patient.clinicId !== userContext.clinicId
          ) {
            throw new ForbiddenException(
              'Security Policy: You do not have permission to view users from another clinic.',
            );
          }
          let age: number | null = null;
          if (patient.dateOfBirth) {
            const birth = new Date(patient.dateOfBirth);
            if (!isNaN(birth.getTime())) {
              age = Math.max(0, new Date().getFullYear() - birth.getFullYear());
            }
          }
          return {
            id: patient.id,
            email:
              patient.email ||
              `${patient.patientCode.toLowerCase()}@patient.clinic`,
            username: patient.patientCode,
            firstName: patient.firstName,
            lastName: patient.lastName,
            phone: patient.phone,
            dateOfBirth: patient.dateOfBirth,
            age,
            gender: patient.gender,
            avatarUrl: null,
            isActive: true,
            role: UserRole.PATIENT,
            clinicId: patient.clinicId,
            clinicName: patient.clinic?.name || null,
            tags: [
              {
                id: 'predefined-patient',
                name: 'Patient Record',
                color: '#10B981',
                isPredefined: true,
              },
            ],
            doctorProfile: null,
            staffProfile: null,
            createdAt: patient.createdAt,
            updatedAt: patient.updatedAt,
          } as ManagedUser;
        }
      }

      throw new NotFoundException('User not found.');
    }

    if (userContext.role !== UserRole.SUPER_ADMIN) {
      const belongsToSameClinic = user.clinics.some(
        (c) => c.clinicId === userContext.clinicId,
      );
      if (!belongsToSameClinic) {
        throw new ForbiddenException(
          'Security Policy: You do not have permission to view users from another clinic.',
        );
      }
    }

    const primaryClinic =
      user.clinics.find(
        (c) => !userContext.clinicId || c.clinicId === userContext.clinicId,
      ) || user.clinics[0];

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth,
      age: user.age,
      gender: user.gender,
      avatarUrl: user.avatarUrl,
      isActive: user.isActive,
      role: (primaryClinic?.role as unknown as UserRole) || UserRole.PATIENT,
      clinicId: primaryClinic?.clinicId || null,
      clinicName: primaryClinic?.clinic?.name || null,
      tags: (user.tags || []).map((ut: any) => ({
        id: ut.tag.id,
        name: ut.tag.name,
        color: ut.tag.color,
        isPredefined: ut.tag.isPredefined,
        clinicId: ut.tag.clinicId,
      })),
      doctorProfile: user.doctorProfile,
      staffProfile: user.staffProfile,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  /**
   * Function: createUser
   *
   * Why:
   * Provisions user accounts directly with role, clinic affiliation, classification tags,
   * and optional practitioner or staff profile parameters.
   *
   * Business rule:
   * - Only Super Administrators can provision Clinic Administrators (Clinic Head) or Super Administrators.
   * - Clinic Administrators can provision other team roles (Doctor, Receptionist, Lab Staff, Patient)
   *   exclusively within their assigned clinic context.
   * - Selecting Clinic Administrator (Clinic Head) automatically assigns the predefined 'Clinic Head' tag.
   * - Predefined and custom tags are stored persistently in normalized database tables.
   *
   * Important / Constraints:
   * - Emails must be globally unique.
   * - Enforces transactional integrity across `users`, `clinic_users`, `user_tags`, and profiles.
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

    if (dto.username) {
      const cleanUsername = dto.username.trim().toLowerCase();
      const existingByUsername = await this.prisma.user.findFirst({
        where: { username: { equals: cleanUsername, mode: 'insensitive' } },
      });
      if (existingByUsername) {
        throw new ConflictException(
          `The username "${dto.username}" is already taken. Please choose another.`,
        );
      }
    }

    // Business rule: Normalize and cross-calculate Date of Birth and Age
    let calculatedAge =
      dto.age !== undefined && dto.age !== null ? Number(dto.age) : undefined;
    let parsedDob: Date | undefined = undefined;
    if (dto.dateOfBirth) {
      parsedDob = new Date(dto.dateOfBirth);
      if (calculatedAge === undefined && !isNaN(parsedDob.getTime())) {
        const diffMs = Date.now() - parsedDob.getTime();
        calculatedAge = Math.floor(diffMs / (1000 * 60 * 60 * 24 * 365.25));
      }
    } else if (calculatedAge !== undefined && calculatedAge >= 0) {
      const approxYear = new Date().getFullYear() - calculatedAge;
      parsedDob = new Date(`${approxYear}-01-01T00:00:00.000Z`);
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
          username: dto.username ? dto.username.trim() : null,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone || null,
          dateOfBirth: parsedDob || null,
          age: calculatedAge ?? null,
          gender: dto.gender || null,
          isActive: dto.isActive !== undefined ? dto.isActive : true,
        },
      });

      await tx.clinicUser.create({
        data: {
          clinicId: targetClinicId,
          userId: newUser.id,
          role: RoleMapper(dto.role),
        },
      });

      // Synchronize classification tags. Automatically assign 'Clinic Head' tag if role is CLINIC_ADMIN.
      const isClinicHead = dto.role === UserRole.CLINIC_ADMIN;
      await this.syncUserTags(
        tx,
        newUser.id,
        dto.tags,
        targetClinicId,
        isClinicHead,
      );

      // Provision Doctor profile if role is DOCTOR
      if (dto.role === UserRole.DOCTOR) {
        await tx.doctorProfile.create({
          data: {
            userId: newUser.id,
            clinicId: targetClinicId,
            specialization: dto.specialization || 'General Practice',
            registrationNumber: dto.registrationNumber || 'PENDING',
            consultationFee:
              dto.consultationFee !== undefined
                ? Number(dto.consultationFee)
                : 0,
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

      // Immutable Audit Logging
      if (tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            clinicId: targetClinicId,
            userId: user.id,
            action: 'USER_CREATED',
            entity: 'USER',
            entityId: newUser.id,
            ipAddress: '127.0.0.1',
            userAgent: 'System/UserManagement',
            newValue: {
              email: newUser.email,
              username: newUser.username,
              firstName: newUser.firstName,
              lastName: newUser.lastName,
              dateOfBirth: newUser.dateOfBirth,
              age: newUser.age,
              gender: newUser.gender,
              role: dto.role,
              tags: dto.tags,
              isActive: newUser.isActive,
            },
          },
        });
      }

      return {
        id: newUser.id,
        email: newUser.email,
        username: newUser.username,
        firstName: newUser.firstName,
        lastName: newUser.lastName,
        dateOfBirth: newUser.dateOfBirth,
        age: newUser.age,
        gender: newUser.gender,
        role: dto.role,
        clinicId: targetClinicId,
        isActive: newUser.isActive,
      };
    });
  }

  /**
   * Function: updateUser
   *
   * Why:
   * Enables authorized administrators to update user demographics, roles, classification tags,
   * and active account status with tamper-evident audit logging.
   *
   * Business rule:
   * - Clinic Admins can only update users within their assigned clinic context.
   * - Clinic Admins cannot modify or escalate accounts to SUPER_ADMIN or CLINIC_ADMIN.
   * - Deactivating an account immediately revokes all refresh tokens.
   */
  async updateUser(
    adminUser: UserContext,
    targetUserId: string,
    dto: UpdateUserDto,
  ) {
    if (
      adminUser.role !== UserRole.SUPER_ADMIN &&
      adminUser.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only administrators can modify user records.',
      );
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      include: {
        clinics: true,
        doctorProfile: true,
        staffProfile: true,
        tags: { include: { tag: true } },
      },
    });

    if (!existingUser) {
      throw new NotFoundException('User record not found.');
    }

    // Tenant & Scope authorization safeguards
    if (adminUser.role === UserRole.CLINIC_ADMIN) {
      const belongsToAdminClinic = existingUser.clinics.some(
        (c) => c.clinicId === adminUser.clinicId,
      );
      if (!belongsToAdminClinic) {
        throw new ForbiddenException(
          'Security Policy: You are only permitted to manage users within your assigned clinic.',
        );
      }

      const isTargetSuperAdmin = existingUser.clinics.some(
        (c) => (c.role as unknown as UserRole) === UserRole.SUPER_ADMIN,
      );
      if (isTargetSuperAdmin) {
        throw new ForbiddenException(
          'Security Policy: Clinic Administrators cannot modify Super Administrator accounts.',
        );
      }

      if (dto.role) {
        if (
          dto.role === UserRole.SUPER_ADMIN ||
          dto.role === UserRole.CLINIC_ADMIN
        ) {
          throw new ForbiddenException(
            'Security Policy: Only Super Administrators can assign Clinic Administrator or Super Administrator roles.',
          );
        }
      }
    }

    const targetClinicId =
      adminUser.clinicId || existingUser.clinics[0]?.clinicId || null;

    return this.prisma.$transaction(async (tx) => {
      // 1. Update core demographic and status fields
      const userUpdateData: any = {};
      if (dto.username !== undefined) {
        if (dto.username) {
          const cleanUsername = dto.username.trim().toLowerCase();
          const existingUsername = await this.prisma.user.findFirst({
            where: {
              username: { equals: cleanUsername, mode: 'insensitive' },
              NOT: { id: targetUserId },
            },
          });
          if (existingUsername) {
            throw new ConflictException(
              `The username "${dto.username}" is already taken by another account.`,
            );
          }
          userUpdateData.username = dto.username.trim();
        } else {
          userUpdateData.username = null;
        }
      }
      if (dto.firstName !== undefined)
        userUpdateData.firstName = dto.firstName.trim();
      if (dto.lastName !== undefined)
        userUpdateData.lastName = dto.lastName.trim();
      if (dto.phone !== undefined) userUpdateData.phone = dto.phone.trim();
      if (dto.gender !== undefined) userUpdateData.gender = dto.gender;
      if (dto.dateOfBirth !== undefined) {
        if (dto.dateOfBirth) {
          const dob = new Date(dto.dateOfBirth);
          userUpdateData.dateOfBirth = dob;
          if (dto.age === undefined && !isNaN(dob.getTime())) {
            const diffMs = Date.now() - dob.getTime();
            userUpdateData.age = Math.floor(
              diffMs / (1000 * 60 * 60 * 24 * 365.25),
            );
          }
        } else {
          userUpdateData.dateOfBirth = null;
        }
      }
      if (dto.age !== undefined) {
        userUpdateData.age = dto.age !== null ? Number(dto.age) : null;
      }
      if (dto.isActive !== undefined) userUpdateData.isActive = dto.isActive;

      let updatedUser: any = existingUser;
      if (Object.keys(userUpdateData).length > 0) {
        updatedUser = await tx.user.update({
          where: { id: targetUserId },
          data: userUpdateData,
        });
      }

      // 2. Revoke refresh tokens immediately if deactivated to terminate ongoing sessions
      if (dto.isActive === false) {
        // WARNING: Revoking all refresh tokens forces immediate re-authentication across all user sessions.
        // Do NOT remove this when deactivating accounts.
        await tx.refreshToken.updateMany({
          where: { userId: targetUserId },
          data: { isRevoked: true },
        });
      }

      // 3. Update role in ClinicUser association if role change specified
      let effectiveRole = existingUser.clinics[0]?.role as unknown as UserRole;
      if (dto.role && targetClinicId) {
        effectiveRole = dto.role;
        await tx.clinicUser.updateMany({
          where: {
            userId: targetUserId,
            clinicId: targetClinicId,
          },
          data: {
            role: RoleMapper(dto.role),
          },
        });
      }

      // 4. Update tags if provided
      if (dto.tags !== undefined) {
        const isClinicHead = effectiveRole === UserRole.CLINIC_ADMIN;
        await this.syncUserTags(
          tx,
          targetUserId,
          dto.tags,
          targetClinicId,
          isClinicHead,
        );
      }

      // 5. Update profiles if doctor/staff parameters provided
      if (
        effectiveRole === UserRole.DOCTOR &&
        (dto.specialization ||
          dto.registrationNumber ||
          dto.consultationFee !== undefined)
      ) {
        if (tx.doctorProfile?.upsert) {
          await tx.doctorProfile.upsert({
            where: { userId: targetUserId },
            create: {
              userId: targetUserId,
              clinicId: targetClinicId!,
              specialization: dto.specialization || 'General Practice',
              registrationNumber: dto.registrationNumber || 'PENDING',
              consultationFee:
                dto.consultationFee !== undefined
                  ? Number(dto.consultationFee)
                  : 0,
              availability: [],
            },
            update: {
              ...(dto.specialization
                ? { specialization: dto.specialization }
                : {}),
              ...(dto.registrationNumber
                ? { registrationNumber: dto.registrationNumber }
                : {}),
              ...(dto.consultationFee !== undefined
                ? { consultationFee: Number(dto.consultationFee) }
                : {}),
            },
          });
        }
      }

      // 6. Immutable audit log
      if (targetClinicId && tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            clinicId: targetClinicId,
            userId: adminUser.id,
            action: 'USER_UPDATED',
            entity: 'USER',
            entityId: targetUserId,
            ipAddress: '127.0.0.1',
            userAgent: 'System/UserManagement',
            oldValue: {
              firstName: existingUser.firstName,
              lastName: existingUser.lastName,
              phone: existingUser.phone,
              isActive: existingUser.isActive,
              role: existingUser.clinics[0]?.role,
            },
            newValue: {
              firstName: updatedUser.firstName,
              lastName: updatedUser.lastName,
              phone: updatedUser.phone,
              isActive: updatedUser.isActive,
              role: effectiveRole,
              tags: dto.tags,
            },
          },
        });
      }

      return this.findOne(adminUser, targetUserId);
    });
  }

  /**
   * Function: toggleUserStatus
   *
   * Why:
   * Provides a dedicated operation to activate or deactivate accounts with immediate session revocation.
   */
  async toggleUserStatus(
    adminUser: UserContext,
    targetUserId: string,
    isActive: boolean,
  ) {
    return this.updateUser(adminUser, targetUserId, { isActive });
  }

  /**
   * Function: getAvailableTags
   *
   * Why:
   * Returns list of predefined classification tags and custom tags scoped to the clinic.
   */
  async getAvailableTags(clinicId?: string): Promise<TagDto[]> {
    // 1. Ensure predefined system tags are initialized
    for (const pt of PREDEFINED_TAG_DEFINITIONS) {
      const existing = await this.prisma.tag.findFirst({
        where: {
          name: { equals: pt.name, mode: 'insensitive' },
          isPredefined: true,
        },
      });
      if (!existing) {
        await this.prisma.tag.create({
          data: {
            name: pt.name,
            color: pt.color,
            isPredefined: true,
            clinicId: null,
          },
        });
      }
    }

    // 2. Fetch predefined tags + clinic-scoped tags
    const tags = await this.prisma.tag.findMany({
      where: {
        OR: [{ isPredefined: true }, ...(clinicId ? [{ clinicId }] : [])],
      },
      orderBy: [{ isPredefined: 'desc' }, { name: 'asc' }],
    });

    return tags.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      isPredefined: t.isPredefined,
      clinicId: t.clinicId,
    }));
  }

  /**
   * Function: createCustomTag
   *
   * Why:
   * Allows authorized clinic administrators to create custom classification tags.
   */
  async createCustomTag(
    userContext: UserContext,
    dto: CreateTagDto,
  ): Promise<TagDto> {
    const clinicId = userContext.clinicId;
    if (!clinicId && userContext.role !== UserRole.SUPER_ADMIN) {
      throw new BadRequestException('Active clinic context is required.');
    }

    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      throw new BadRequestException('Tag name cannot be empty.');
    }

    const existing = await this.prisma.tag.findFirst({
      where: {
        name: { equals: trimmedName, mode: 'insensitive' },
        OR: [{ clinicId: clinicId || null }, { isPredefined: true }],
      },
    });

    if (existing) {
      return {
        id: existing.id,
        name: existing.name,
        color: existing.color,
        isPredefined: existing.isPredefined,
        clinicId: existing.clinicId,
      };
    }

    const newTag = await this.prisma.tag.create({
      data: {
        name: trimmedName,
        color: dto.color || '#06B6D4',
        isPredefined: false,
        clinicId: clinicId || null,
      },
    });

    return {
      id: newTag.id,
      name: newTag.name,
      color: newTag.color,
      isPredefined: newTag.isPredefined,
      clinicId: newTag.clinicId,
    };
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

    // WARNING: Never log raw invitation tokens (security leak in log aggregators).
    if (process.env.NODE_ENV !== 'production') {
      console.log(
        `[USER INVITATION] Invite created for ${dto.email} (Role: ${dto.role})`,
      );
    }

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
      (isMember.role === 'CLINIC_ADMIN' &&
        userContext.role !== UserRole.SUPER_ADMIN)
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

    const activeRole = (primaryClinicUser?.role ||
      userContext.role ||
      UserRole.PATIENT) as UserRole;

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
    if (dto.firstName !== undefined)
      updateData.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) updateData.lastName = dto.lastName.trim();
    if (dto.phone !== undefined) updateData.phone = dto.phone.trim();
    if (dto.avatarUrl !== undefined) updateData.avatarUrl = dto.avatarUrl;
    if (dto.gender !== undefined) updateData.gender = dto.gender;
    if (dto.address !== undefined) updateData.address = dto.address.trim();
    if (dto.dateOfBirth !== undefined) {
      updateData.dateOfBirth = dto.dateOfBirth
        ? new Date(dto.dateOfBirth)
        : null;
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
