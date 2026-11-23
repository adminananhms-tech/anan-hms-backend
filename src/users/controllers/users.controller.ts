/**
 * File: users.controller.ts
 *
 * Purpose:
 * Exposes REST endpoints for User Management and Self-Service Profile operations.
 *
 * Why this file exists:
 * Provides a secure API boundary for users across all roles (Super Admin, Clinic Admin,
 * Doctor, Receptionist, Lab Staff, Patient) to view/update their personal profile,
 * as well as administrative endpoints for team member provisioning and role management.
 *
 * Important:
 * - Profile endpoints (`/profile/me`, `/profile/photo`) are open to any authenticated user
 *   and strictly scoped to the caller's JWT user context.
 * - Administrative endpoints (`createUser`, `inviteUser`, `updateUserRole`, `forceResetPassword`)
 *   are protected by `@Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)` guards.
 *
 * Related features:
 * Profile Management, Staff & User Management, Roles & Permissions.
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UsersService } from '../services/users.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserContext, UserRole } from '@clinic-management/types';
import {
  CreateUserDto,
  UpdateUserDto,
  CreateTagDto,
  UpdateUserStatusDto,
  InviteUserDto,
  UpdateProfileDto,
  UpdateDoctorProfileDto,
  UpdateStaffProfileDto,
} from '@clinic-management/validation';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  /**
   * Function: getMyProfile
   *
   * Why:
   * Enables every authenticated user to retrieve their own profile details.
   *
   * Business rule:
   * Accessible to all logged-in roles; returns caller's personal and read-only account data.
   *
   * Important / Constraints:
   * Reads only from the verified JWT context (`user.id`).
   */
  @Get('profile/me')
  @ApiOperation({ summary: 'Get current logged-in user profile details' })
  @ApiResponse({
    status: 200,
    description: 'User profile retrieved successfully.',
  })
  getMyProfile(@CurrentUser() user: UserContext) {
    return this.usersService.getMyProfile(user);
  }

  /**
   * Function: updateMyProfile
   *
   * Why:
   * Allows logged-in users to update their own personal information (Name, Phone, Address).
   *
   * Business rule:
   * Users can only edit their own personal data. Account governance fields remain read-only.
   *
   * Important / Constraints:
   * Must never allow modifying role, clinicId, or isActive status.
   */
  @Put('profile/me')
  @ApiOperation({
    summary: 'Update personal profile information for logged-in user',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile updated successfully.',
  })
  updateMyProfile(
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateMyProfile(user, dto);
  }

  /**
   * Function: updateMyAvatar
   *
   * Why:
   * Allows logged-in users to set or remove their profile photo.
   *
   * Business rule:
   * Changes take effect immediately on the caller's user record.
   */
  @Post('profile/photo')
  @ApiOperation({
    summary: 'Update or remove profile avatar for logged-in user',
  })
  @ApiResponse({
    status: 200,
    description: 'Profile avatar updated successfully.',
  })
  updateMyAvatar(
    @CurrentUser() user: UserContext,
    @Body() body: { avatarUrl?: string | null },
  ) {
    return this.usersService.updateMyAvatar(user, body.avatarUrl);
  }

  @Get()
  @ApiOperation({ summary: 'List all users associated with this clinic' })
  @ApiResponse({ status: 200, description: 'List of clinic team members.' })
  findAll(
    @CurrentUser() user: UserContext,
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('tag') tag?: string,
    @Query('status') status?: string,
    @Query('clinicId') clinicId?: string,
    @Query('staffOnly') staffOnly?: string,
    @Query('excludePatients') excludePatients?: string,
  ) {
    return this.usersService.findAll(user, {
      search,
      role,
      tag,
      status,
      clinicId,
      staffOnly: staffOnly === 'true' || staffOnly === '1',
      excludePatients:
        excludePatients === 'true' ||
        excludePatients === '1' ||
        staffOnly === 'true' ||
        staffOnly === '1',
    });
  }

  @Get('tags')
  @ApiOperation({
    summary: 'List predefined and clinic-scoped classification tags',
  })
  @ApiResponse({ status: 200, description: 'List of classification tags.' })
  getTags(@CurrentUser() user: UserContext) {
    return this.usersService.getAvailableTags(user.clinicId || undefined);
  }

  @Post('tags')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Create a custom classification tag for this clinic',
  })
  @ApiResponse({ status: 201, description: 'Tag created.' })
  createCustomTag(@CurrentUser() user: UserContext, @Body() dto: CreateTagDto) {
    return this.usersService.createCustomTag(user, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get specific user details by ID' })
  @ApiResponse({ status: 200, description: 'User details.' })
  findOne(@Param('id') targetUserId: string, @CurrentUser() user: UserContext) {
    return this.usersService.findOne(user, targetUserId);
  }

  @Post()
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create and link a new user account directly' })
  @ApiResponse({ status: 201, description: 'User account created.' })
  @ApiResponse({
    status: 403,
    description: 'Only administrators can create users.',
  })
  createUser(
    @CurrentUser() adminUser: UserContext,
    @Body() dto: CreateUserDto,
  ) {
    return this.usersService.createUser(adminUser, dto);
  }

  @Post('register-staff')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Register staff member (compatibility endpoint)' })
  @ApiResponse({ status: 201, description: 'Staff registered.' })
  registerStaff(
    @CurrentUser() adminUser: UserContext,
    @Body() dto: CreateUserDto,
  ) {
    return this.usersService.createUser(adminUser, dto);
  }

  @Patch(':id')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update user details, tags, and status' })
  @ApiResponse({ status: 200, description: 'User updated.' })
  updateUser(
    @Param('id') targetUserId: string,
    @CurrentUser() adminUser: UserContext,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateUser(adminUser, targetUserId, dto);
  }

  @Put(':id')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update user details (PUT alias)' })
  @ApiResponse({ status: 200, description: 'User updated.' })
  updateUserPut(
    @Param('id') targetUserId: string,
    @CurrentUser() adminUser: UserContext,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateUser(adminUser, targetUserId, dto);
  }

  @Patch(':id/status')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Activate or deactivate a user account' })
  @ApiResponse({ status: 200, description: 'User status updated.' })
  updateStatus(
    @Param('id') targetUserId: string,
    @CurrentUser() adminUser: UserContext,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.usersService.toggleUserStatus(
      adminUser,
      targetUserId,
      dto.isActive,
    );
  }

  @Post('invite')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Invite a team member and return an access token' })
  @ApiResponse({
    status: 201,
    description: 'Invitation token successfully generated.',
  })
  inviteUser(
    @CurrentUser() adminUser: UserContext,
    @Body() dto: InviteUserDto,
  ) {
    return this.usersService.inviteUser(adminUser, dto);
  }

  @Patch(':id/role')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a user role' })
  @ApiResponse({ status: 200, description: 'Role updated successfully.' })
  updateUserRole(
    @Param('id') targetUserId: string,
    @CurrentUser() adminUser: UserContext,
    @Body() body: { role: UserRole },
  ) {
    return this.usersService.updateUserRole(targetUserId, adminUser, body.role);
  }

  @Post(':id/reset-password')
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Force reset a user password' })
  @ApiResponse({ status: 200, description: 'Password reset successfully.' })
  forceResetPassword(
    @Param('id') targetUserId: string,
    @CurrentUser() adminUser: UserContext,
    @Body() body: { password: newPassword },
  ) {
    return this.usersService.forceResetPassword(
      targetUserId,
      adminUser,
      body.password,
    );
  }

  @Put(':userId/doctor-profile')
  @ApiOperation({
    summary:
      'Upsert doctor profile parameters (specialization, availability, fee)',
  })
  @ApiResponse({ status: 200, description: 'Doctor profile updated.' })
  upsertDoctorProfile(
    @Param('userId') targetUserId: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateDoctorProfileDto,
  ) {
    return this.usersService.upsertDoctorProfile(targetUserId, user, dto);
  }

  @Put(':userId/staff-profile')
  @ApiOperation({ summary: 'Upsert staff profile details' })
  @ApiResponse({ status: 200, description: 'Staff details updated.' })
  upsertStaffProfile(
    @Param('userId') targetUserId: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateStaffProfileDto,
  ) {
    return this.usersService.upsertStaffProfile(targetUserId, user, dto);
  }
}

// Inline type definition fallback helper
type newPassword = string;
