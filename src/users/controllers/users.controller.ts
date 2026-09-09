import { Controller, Get, Post, Patch, Put, Body, Param } from '@nestjs/common';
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

  @Get('profile/me')
  @ApiOperation({ summary: 'Get current logged-in user profile details' })
  @ApiResponse({ status: 200, description: 'User profile retrieved successfully.' })
  getMyProfile(@CurrentUser() user: UserContext) {
    return this.usersService.getMyProfile(user);
  }

  @Put('profile/me')
  @ApiOperation({ summary: 'Update personal profile information for logged-in user' })
  @ApiResponse({ status: 200, description: 'User profile updated successfully.' })
  updateMyProfile(
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateMyProfile(user, dto);
  }

  @Post('profile/photo')
  @ApiOperation({ summary: 'Update or remove profile avatar for logged-in user' })
  @ApiResponse({ status: 200, description: 'Profile avatar updated successfully.' })
  updateMyAvatar(
    @CurrentUser() user: UserContext,
    @Body() body: { avatarUrl?: string },
  ) {
    return this.usersService.updateMyAvatar(user, body.avatarUrl);
  }

  @Get()
  @ApiOperation({ summary: 'List all users associated with this clinic' })
  @ApiResponse({ status: 200, description: 'List of clinic team members.' })
  findAll(@CurrentUser() user: UserContext) {
    return this.usersService.findAll(user);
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
