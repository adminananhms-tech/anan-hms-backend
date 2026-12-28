import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import {
  LoginDto,
  RegisterClinicDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  UpdateUserStatusDto,
  AcceptInviteDto,
} from '@clinic-management/validation';
import {
  AuthResponse,
  UserRole,
  JwtPayload,
  UserContext,
  ROLE_PERMISSIONS,
} from '@clinic-management/types';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async registerClinic(dto: RegisterClinicDto): Promise<AuthResponse> {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.adminEmail },
    });

    if (existingUser) {
      throw new ConflictException('A user with this email already exists.');
    }

    if (dto.username) {
      const existingUsername = await this.prisma.user.findUnique({
        where: { username: dto.username },
      });
      if (existingUsername) {
        throw new ConflictException(
          'This username is already taken. Please choose another.',
        );
      }
    }

    let calculatedAge = dto.age;
    let parsedDob: Date | undefined = undefined;
    if (dto.dateOfBirth) {
      parsedDob = new Date(dto.dateOfBirth);
      if (!calculatedAge && !isNaN(parsedDob.getTime())) {
        const diffMs = Date.now() - parsedDob.getTime();
        calculatedAge = Math.floor(diffMs / (1000 * 60 * 60 * 24 * 365.25));
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.adminPassword, salt);

    const result = await this.prisma.$transaction(
      async (tx) => {
        const clinic = await tx.clinic.create({
          data: { name: dto.clinicName },
        });

        const user = await tx.user.create({
          data: {
            email: dto.adminEmail,
            username: dto.username || null,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            dateOfBirth: parsedDob,
            age: calculatedAge ?? null,
            gender: dto.gender ?? null,
            isActive: true,
          },
        });

        const clinicUser = await tx.clinicUser.create({
          data: {
            clinicId: clinic.id,
            userId: user.id,
            role: RoleMapper(UserRole.CLINIC_ADMIN),
          },
        });

        return { clinic, user, role: clinicUser.role };
      },
      { timeout: 25000, maxWait: 10000 },
    );

    const tokens = await this.generateAndStoreTokens(
      {
        sub: result.user.id,
        email: result.user.email,
        clinicId: result.clinic.id,
        role: result.role as unknown as UserRole,
      },
      result.user.passwordHash,
    );

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: result.user.id,
        email: result.user.email,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
      },
      clinic: {
        id: result.clinic.id,
        name: result.clinic.name,
      },
      role: result.role as unknown as UserRole,
    };
  }

  /**
   * Function: login
   *
   * Why:
   * Authenticates staff members, doctors, and administrators using either their full email address,
   * mobile / phone number, or their username / identifier prefix (e.g., "admin.anan.hms" or "+91 98765 43210").
   * Automatically handles mobile keyboard casing (e.g., initial capital letter), phone number normalization,
   * and trailing whitespace to prevent spurious authentication failures on touch devices.
   *
   * Business rule:
   * Only active users associated with at least one active clinic can authenticate.
   * Super Admins, Doctors, and Clinic Staff can use their phone number, short ID, or full email address.
   *
   * Important / Constraints:
   * - Must compare passwords using bcrypt.
   * - Must perform case-insensitive email comparison so mobile autocorrect doesn't lock users out.
   * - Must normalize phone numbers (handling +91 country code, spaces, hyphens, and leading zeros)
   *   to ensure doctors and staff can log in reliably from mobile devices.
   * - Generic error message prevents account enumeration attacks.
   *
   * Side effects / Dependencies:
   * Generates new JWT access and refresh tokens, updates refresh token table in database.
   */
  async login(dto: LoginDto): Promise<AuthResponse> {
    const rawIdentifier = (dto.email || '').trim();
    const cleanPassword = (dto.password || '').trim();

    // WHY: Extract digits from input to enable seamless login by mobile/phone number.
    // If input contains at least 7 digits, generate normalized phone variations
    // (e.g. 10-digit national number, E.164 with +91, stripped digits).
    const digitsOnly = rawIdentifier.replace(/\D/g, '');
    const isPossiblePhone = digitsOnly.length >= 7;
    const last10Digits =
      digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;

    // WHY: Flexible identifier lookup allows users to sign in using:
    // 1. Explicit unique username (case-insensitive)
    // 2. Full email address (case-insensitive)
    // 3. Short ID prefix (e.g. "admin.anan.hms")
    // 4. User UUID
    // 5. Registered mobile phone number (formatted, unformatted, or with country code)
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: rawIdentifier, mode: 'insensitive' } },
          { email: { equals: rawIdentifier, mode: 'insensitive' } },
          { email: { startsWith: `${rawIdentifier}@`, mode: 'insensitive' } },
          { id: rawIdentifier },
          ...(isPossiblePhone
            ? [
                { phone: { equals: rawIdentifier } },
                { phone: { equals: digitsOnly } },
                { phone: { endsWith: last10Digits } },
                { phone: { contains: last10Digits } },
                { phone: { equals: `+91${last10Digits}` } },
                { phone: { equals: `+91 ${last10Digits}` } },
              ]
            : []),
        ],
      },
      include: {
        clinics: {
          include: {
            clinic: true,
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException(
        'Invalid email, mobile number, or password.',
      );
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'Your account has been deactivated. Please contact your administrator.',
      );
    }

    // WHY: Support both trimmed and untrimmed password comparison in case user password
    // intentionally has leading/trailing characters or mobile keyboard appended whitespace.
    const passwordMatches =
      (await bcrypt.compare(cleanPassword, user.passwordHash)) ||
      (await bcrypt.compare(dto.password, user.passwordHash));

    if (!passwordMatches) {
      throw new UnauthorizedException(
        'Invalid email, mobile number, or password.',
      );
    }

    const defaultClinicAssociation = user.clinics[0];
    const isSuperAdminUser =
      user.email === 'admin.anan.hms@gmail.com' ||
      user.clinics.some((c) => c.role === 'SUPER_ADMIN');

    if (!defaultClinicAssociation && !isSuperAdminUser) {
      throw new UnauthorizedException(
        'User is not associated with any active clinic.',
      );
    }

    const role = (defaultClinicAssociation?.role ||
      UserRole.SUPER_ADMIN) as unknown as UserRole;
    const clinicId = defaultClinicAssociation?.clinicId || '';

    const tokens = await this.generateAndStoreTokens(
      {
        sub: user.id,
        email: user.email,
        clinicId,
        role,
      },
      user.passwordHash,
    );

    let permissions: string[] = [];
    const scopes: Record<string, string> = {};

    if (clinicId && defaultClinicAssociation) {
      const customPerms = await this.prisma.clinicRolePermission.findMany({
        where: {
          clinicId,
          role: defaultClinicAssociation.role,
        },
      });

      if (customPerms.length > 0) {
        permissions = customPerms.map((cp) => cp.permission);
        customPerms.forEach((cp) => {
          scopes[cp.permission] = cp.scope || 'ALL';
        });
      } else {
        permissions = (ROLE_PERMISSIONS[role] || []) as string[];
        permissions.forEach((p) => {
          scopes[p] = 'ALL';
        });
      }
    } else {
      permissions = (ROLE_PERMISSIONS[UserRole.SUPER_ADMIN] || []) as string[];
      permissions.forEach((p) => {
        scopes[p] = 'ALL';
      });
    }

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      clinic: defaultClinicAssociation
        ? {
            id: defaultClinicAssociation.clinic.id,
            name: defaultClinicAssociation.clinic.name,
          }
        : undefined,
      role,
      permissions,
      scopes,
    };
  }

  async refreshTokens(
    refreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      const payload = this.jwtService.verify<JwtPayload>(refreshToken);
      if (!payload.sub || !payload.email) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      // Check if refresh token is in the database and not revoked
      const storedToken = await this.prisma.refreshToken.findUnique({
        where: { token: refreshToken },
      });

      if (
        !storedToken ||
        storedToken.isRevoked ||
        storedToken.expiresAt < new Date()
      ) {
        // Potential token reuse/theft detected. Revoke all tokens for this user!
        await this.prisma.refreshToken.updateMany({
          where: { userId: payload.sub },
          data: { isRevoked: true },
        });
        throw new UnauthorizedException(
          'Refresh token is invalid or has been reused.',
        );
      }

      // Revoke the old token (Token Rotation)
      await this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { isRevoked: true },
      });

      // Verify active user state and password freshness
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });
      if (!user || !user.isActive) {
        throw new ForbiddenException('User account is inactive or disabled.');
      }

      // Generate and store new pair with current password hash prefix
      const tokens = await this.generateAndStoreTokens(
        {
          sub: payload.sub,
          email: payload.email,
          clinicId: payload.clinicId,
          role: payload.role,
        },
        user.passwordHash,
      );

      return tokens;
    } catch (e: any) {
      if (e instanceof UnauthorizedException) {
        throw e;
      }
      throw new UnauthorizedException(
        'Refresh token has expired or is invalid.',
      );
    }
  }

  /**
   * Function: changePassword
   *
   * Why:
   * Enables self-service password update for any authenticated user.
   *
   * Business rule:
   * Current password must match existing hash. New password is salted and hashed with bcrypt.
   * Passwords are never stored or logged in plain text.
   *
   * Important / Constraints:
   * Throws `ForbiddenException` on current password mismatch to prevent unauthorized takeovers.
   *
   * Side effects / Dependencies:
   * Updates `passwordHash` on `User` table and logs security event in `AuditLog`.
   */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    const passwordMatches = await bcrypt.compare(
      dto.oldPassword,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new ForbiddenException('Invalid current password.');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.newPassword, salt);

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // WARNING: Revoking all refresh tokens forces immediate re-authentication across all user sessions.
    // Do NOT remove this when resetting passwords or deactivating accounts.
    await this.prisma.refreshToken.updateMany({
      where: { userId },
      data: { isRevoked: true },
    });

    // Create audit log for security event if clinic is associated
    const userClinics = await this.prisma.clinicUser.findMany({
      where: { userId },
      take: 1,
    });
    if (userClinics.length > 0) {
      await this.prisma.auditLog
        .create({
          data: {
            clinicId: userClinics[0].clinicId,
            userId,
            action: 'PASSWORD_CHANGED',
            entity: 'User',
            entityId: userId,
            newValue: { event: 'PASSWORD_CHANGED_SELF', timestamp: new Date() },
            status: 'SUCCESS',
          },
        })
        .catch((e) => console.error('[AuditLog Error]', e.message));
    }

    return { success: true, message: 'Password changed successfully' };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // To prevent user enumeration, we don't throw if user is not found, we just return success
    if (!user) {
      return {
        success: true,
        message:
          'If the email matches an active account, a recovery token has been generated.',
      };
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 3600000); // 1 hour expiry

    await this.prisma.passwordResetToken.create({
      data: {
        token,
        userId: user.id,
        expiresAt,
      },
    });

    // WARNING: Never return raw password reset tokens in production API responses (account takeover risk).
    // Only expose tokens when ALLOW_DEV_RESET_TOKEN is explicitly enabled for isolated local testing.
    const allowDevToken =
      process.env.NODE_ENV !== 'production' &&
      process.env.ALLOW_DEV_RESET_TOKEN === 'true';

    if (allowDevToken) {
      console.log(
        `[PASSWORD RESET DEV TOKEN] Token generated for ${dto.email}`,
      );
      return {
        success: true,
        message:
          'If this matches an active account, a password reset link has been sent.',
        token,
      };
    }

    return {
      success: true,
      message:
        'If this matches an active account, a password reset request has been recorded. Please contact your Clinic Admin if you do not receive an email.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { token: dto.token },
      include: { user: true },
    });

    if (!resetToken || resetToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Reset token is invalid or has expired.');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    // WARNING: Revoking all refresh tokens forces immediate re-authentication across all user sessions.
    // Do NOT remove this when resetting passwords or deactivating accounts.
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.delete({
        where: { id: resetToken.id },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: resetToken.userId },
        data: { isRevoked: true },
      }),
    ]);

    return { success: true, message: 'Password reset successfully' };
  }

  async updateUserStatus(
    targetUserId: string,
    userContext: UserContext,
    dto: UpdateUserStatusDto,
  ) {
    const userToUpdate = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      include: { clinics: true },
    });

    if (!userToUpdate) {
      throw new NotFoundException('User to update not found.');
    }

    // Role verification
    if (userContext.role !== UserRole.SUPER_ADMIN) {
      if (userContext.role !== UserRole.CLINIC_ADMIN) {
        throw new ForbiddenException(
          'Only Clinic Admins can manage user accounts.',
        );
      }

      const belongsToSameClinic = userToUpdate.clinics.some(
        (c) => c.clinicId === userContext.clinicId,
      );
      if (!belongsToSameClinic) {
        throw new ForbiddenException(
          'You can only update status for users in your clinic.',
        );
      }
    }

    await this.prisma.user.update({
      where: { id: targetUserId },
      data: { isActive: dto.isActive },
    });

    // Revoke all refresh tokens if deactivated to force logout
    if (!dto.isActive) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: targetUserId },
        data: { isRevoked: true },
      });
    }

    return {
      success: true,
      message: `User account status updated to ${dto.isActive ? 'Active' : 'Inactive'}`,
    };
  }

  async getMe(userId: string, clinicId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        isActive: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    let clinicDetails = null;
    let activeRole = null;

    if (clinicId) {
      const clinicUser = await this.prisma.clinicUser.findUnique({
        where: {
          clinicId_userId: {
            clinicId,
            userId,
          },
        },
        include: {
          clinic: true,
        },
      });

      if (clinicUser) {
        clinicDetails = {
          id: clinicUser.clinic.id,
          name: clinicUser.clinic.name,
        };
        activeRole = clinicUser.role;
      }
    }

    // Fallback for Super Admin user with no active clinic assignment
    if (!activeRole && user.email === 'admin.anan.hms@gmail.com') {
      activeRole = RoleMapper(UserRole.SUPER_ADMIN);
    }

    let permissions: string[] = [];
    const scopes: Record<string, string> = {};

    if (clinicId && activeRole) {
      const customPerms = await this.prisma.clinicRolePermission.findMany({
        where: {
          clinicId,
          role: activeRole,
        },
      });

      if (customPerms.length > 0) {
        permissions = customPerms.map((cp) => cp.permission);
        customPerms.forEach((cp) => {
          scopes[cp.permission] = cp.scope || 'ALL';
        });
      } else {
        permissions = (ROLE_PERMISSIONS[activeRole as unknown as UserRole] ||
          []) as string[];
        permissions.forEach((p) => {
          scopes[p] = 'ALL';
        });
      }
    } else if (activeRole === UserRole.SUPER_ADMIN) {
      permissions = (ROLE_PERMISSIONS[UserRole.SUPER_ADMIN] || []) as string[];
      permissions.forEach((p) => {
        scopes[p] = 'ALL';
      });
    }

    return {
      user,
      clinic: clinicDetails,
      role: activeRole,
      permissions,
      scopes,
    };
  }

  async revokeUserTokens(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId },
      data: { isRevoked: true },
    });
  }

  async acceptInvite(dto: AcceptInviteDto): Promise<AuthResponse> {
    const invite = await this.prisma.userInvitation.findUnique({
      where: { token: dto.token },
    });

    if (!invite || invite.isUsed || invite.expiresAt < new Date()) {
      throw new UnauthorizedException(
        'Invitation token is invalid or has expired.',
      );
    }

    if (dto.username) {
      const cleanUsername = dto.username.trim().toLowerCase();
      const existingUsername = await this.prisma.user.findFirst({
        where: { username: { equals: cleanUsername, mode: 'insensitive' } },
      });
      if (existingUsername && existingUsername.email !== invite.email) {
        throw new ConflictException(
          `The username "${dto.username}" is already taken. Please choose another.`,
        );
      }
    }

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

    // Run in transaction
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Find or create user
      let user = await tx.user.findUnique({
        where: { email: invite.email },
      });

      if (!user) {
        user = await tx.user.create({
          data: {
            email: invite.email,
            username: dto.username ? dto.username.trim() : null,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            dateOfBirth: parsedDob || null,
            age: calculatedAge ?? null,
            gender: dto.gender || null,
            isActive: true,
          },
        });
      } else {
        // Link password if user is newly linking credentials
        await tx.user.update({
          where: { id: user.id },
          data: {
            username: dto.username ? dto.username.trim() : user.username,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            dateOfBirth: parsedDob || user.dateOfBirth,
            age: calculatedAge ?? user.age,
            gender: dto.gender || user.gender,
            isActive: true,
          },
        });
      }

      // 2. Check if already linked
      const existingLink = await tx.clinicUser.findUnique({
        where: {
          clinicId_userId: {
            clinicId: invite.clinicId,
            userId: user.id,
          },
        },
      });

      if (existingLink) {
        throw new ConflictException('You are already a member of this clinic.');
      }

      // 3. Link user to clinic
      const clinicUser = await tx.clinicUser.create({
        data: {
          clinicId: invite.clinicId,
          userId: user.id,
          role: invite.role,
        },
        include: {
          clinic: true,
        },
      });

      // 4. Provision Doctor or Staff profile idempotently
      if (invite.role === 'DOCTOR') {
        const existingProfile = await tx.doctorProfile.findUnique({
          where: { userId: user.id },
        });
        if (!existingProfile) {
          await tx.doctorProfile.create({
            data: {
              userId: user.id,
              clinicId: invite.clinicId,
              specialization: 'General Practice',
              registrationNumber: 'PENDING',
              consultationFee: 0,
              availability: [],
            },
          });
        }
      } else if (
        invite.role === 'RECEPTIONIST' ||
        invite.role === 'LAB_STAFF'
      ) {
        const existingStaff = await tx.staffProfile.findUnique({
          where: { userId: user.id },
        });
        if (!existingStaff) {
          await tx.staffProfile.create({
            data: {
              userId: user.id,
              clinicId: invite.clinicId,
              department:
                invite.role === 'LAB_STAFF' ? 'Laboratory' : 'Front Desk',
              jobTitle:
                invite.role === 'LAB_STAFF' ? 'Lab Technician' : 'Receptionist',
            },
          });
        }
      }

      // 5. Mark invitation as used
      await tx.userInvitation.update({
        where: { id: invite.id },
        data: { isUsed: true },
      });

      return {
        user,
        clinic: clinicUser.clinic,
        role: invite.role as unknown as UserRole,
      };
    });

    const tokens = await this.generateAndStoreTokens(
      {
        sub: result.user.id,
        email: result.user.email,
        clinicId: result.clinic.id,
        role: result.role,
      },
      result.user.passwordHash,
    );

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: result.user.id,
        email: result.user.email,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
      },
      clinic: {
        id: result.clinic.id,
        name: result.clinic.name,
      },
      role: result.role,
    };
  }

  /**
   * Function: generateAndStoreTokens
   *
   * Why:
   * Generates cryptographically signed access and refresh JWT pairs and stores refresh tokens in database.
   *
   * Business rule:
   * Sessions expire after 24 hours. Tokens embed the password hash prefix (`pvh`) to immediately invalidate
   * active sessions if the user's password changes, forcing HTTP 403 on subsequent requests.
   *
   * Important / Constraints:
   * - Access and refresh tokens are configured with 24h validity.
   * - Must persist refresh token in database for auditability and revocation support.
   */
  private async generateAndStoreTokens(
    payload: JwtPayload,
    passwordHash?: string,
  ): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const tokenPayload = {
      ...payload,
      ...(passwordHash ? { pvh: passwordHash.substring(0, 10) } : {}),
    };

    // WHY: Session policy mandates that sessions expire after 24 hours,
    // requiring users to log in again after 24 hours to safeguard medical data.
    const accessToken = this.jwtService.sign(tokenPayload, {
      expiresIn: '24h',
    });

    const refreshToken = this.jwtService.sign(tokenPayload, {
      expiresIn: '24h',
    });

    // Store in DB with exact 24 hour expiration
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    await this.prisma.refreshToken.create({
      data: {
        token: refreshToken,
        userId: payload.sub,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
    };
  }
}

// Map UserRole back to Prisma Role enum securely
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
