import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
  Param,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AuthService } from '../services/auth.service';
import {
  LoginDto,
  RegisterClinicDto,
  RefreshTokenDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  UpdateUserStatusDto,
  AcceptInviteDto,
} from '@clinic-management/validation';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserContext, UserRole } from '@clinic-management/types';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  /**
   * Function: register
   *
   * Why:
   * Public self-registration is disabled to prevent unverified tenants and unauthorized user creation.
   *
   * Business rule:
   * Users cannot register themselves. Only authorized administrators or Clinic Heads may provision accounts.
   *
   * Important / Constraints:
   * Must reject all public self-registration attempts with 403 Forbidden.
   */
  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new clinic and its admin user (Disabled)' })
  @ApiResponse({
    status: 403,
    description: 'Public self-registration is permanently disabled.',
  })
  register(@Body() _dto: RegisterClinicDto) {
    // WARNING: Public self-registration is strictly disallowed.
    // Super Admins provision clinics and Clinic Admins provision clinic users.
    throw new ForbiddenException(
      'Public self-registration is disabled. Clinical instances and user accounts must be provisioned by an authorized administrator.',
    );
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and return tokens' })
  @ApiResponse({ status: 200, description: 'Authentication successful.' })
  @ApiResponse({
    status: 401,
    description: 'Invalid credentials or deactivated account.',
  })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token using refresh token' })
  @ApiResponse({ status: 200, description: 'Tokens successfully refreshed.' })
  @ApiResponse({
    status: 401,
    description: 'Invalid or expired refresh token.',
  })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshTokens(dto.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user session profile' })
  @ApiResponse({ status: 200, description: 'Active user context retrieved.' })
  @ApiResponse({ status: 401, description: 'Unauthorized session.' })
  getMe(@CurrentUser() user: UserContext) {
    return this.authService.getMe(user.id, user.clinicId);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Log out active session' })
  @ApiResponse({ status: 200, description: 'Logged out successfully.' })
  async logout(@CurrentUser() user: UserContext) {
    await this.authService.revokeUserTokens(user.id);
    return { success: true, message: 'Session logged out successfully' };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change password for active user session' })
  @ApiResponse({ status: 200, description: 'Password changed successfully.' })
  @ApiResponse({ status: 403, description: 'Invalid current password.' })
  changePassword(
    @CurrentUser() user: UserContext,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.id, dto);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset token via email' })
  @ApiResponse({
    status: 200,
    description: 'Reset token successfully generated.',
  })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using valid reset token' })
  @ApiResponse({ status: 200, description: 'Password updated successfully.' })
  @ApiResponse({ status: 401, description: 'Invalid or expired token.' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('users/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @Roles(UserRole.CLINIC_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Activate or deactivate a user account status' })
  @ApiResponse({
    status: 200,
    description: 'User account status successfully updated.',
  })
  @ApiResponse({ status: 403, description: 'Forbidden action.' })
  updateUserStatus(
    @Param('id') targetUserId: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.authService.updateUserStatus(targetUserId, user, dto);
  }

  @Public()
  @Post('accept-invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Register or link user using unique clinic invitation token',
  })
  @ApiResponse({
    status: 200,
    description: 'Workspace invitation successfully accepted.',
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid or expired invitation token.',
  })
  acceptInvite(@Body() dto: AcceptInviteDto) {
    return this.authService.acceptInvite(dto);
  }
}
