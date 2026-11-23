import {
  Controller,
  Get,
  Put,
  Post,
  Param,
  Body,
  Query,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PermissionsService } from '../services/permissions.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  UserContext,
  UserRole,
  Permission,
  UpdateRolePermissionsDto,
} from '@clinic-management/types';

@ApiTags('Roles & Permissions')
@ApiBearerAuth()
@Controller('permissions')
export class PermissionsController {
  constructor(private permissionsService: PermissionsService) {}

  @Get('catalog')
  @ApiOperation({ summary: 'Get full permission catalog grouped by module' })
  @ApiResponse({ status: 200, description: 'Catalog returned successfully.' })
  getCatalog() {
    return this.permissionsService.getCatalog();
  }

  @Get('roles')
  @RequirePermissions(
    Permission.ROLES_PERMISSIONS_VIEW,
    Permission.CLINIC_SETTINGS,
  )
  @ApiOperation({ summary: 'Get all role permission mappings for clinic' })
  @ApiResponse({ status: 200, description: 'Role permissions returned.' })
  getAllRolePermissions(
    @CurrentUser() user: UserContext,
    @Query('clinicId') clinicId?: string,
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicId
        ? clinicId
        : user.clinicId;
    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }
    return this.permissionsService.getAllRolePermissions(targetClinicId);
  }

  @Get('roles/:role')
  @RequirePermissions(
    Permission.ROLES_PERMISSIONS_VIEW,
    Permission.CLINIC_SETTINGS,
  )
  @ApiOperation({ summary: 'Get permissions and scopes for a specific role' })
  @ApiResponse({ status: 200, description: 'Permissions for role returned.' })
  getRolePermissions(
    @Param('role') role: string,
    @CurrentUser() user: UserContext,
    @Query('clinicId') clinicId?: string,
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicId
        ? clinicId
        : user.clinicId;
    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }
    const roleEnum = role.toUpperCase() as UserRole;
    return this.permissionsService.getRolePermissions(targetClinicId, roleEnum);
  }

  @Put('roles/:role')
  @RequirePermissions(
    Permission.ROLES_PERMISSIONS_MANAGE,
    Permission.CLINIC_SETTINGS_UPDATE,
  )
  @ApiOperation({
    summary: 'Update permissions and scopes for a specific role',
  })
  @ApiResponse({
    status: 200,
    description: 'Permissions updated successfully.',
  })
  updateRolePermissions(
    @Param('role') role: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateRolePermissionsDto,
    @Query('clinicId') clinicId?: string,
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicId
        ? clinicId
        : user.clinicId;
    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }
    const roleEnum = role.toUpperCase() as UserRole;
    return this.permissionsService.updateRolePermissions(
      targetClinicId,
      roleEnum,
      user,
      dto,
    );
  }

  @Post('roles/:role/reset')
  @RequirePermissions(
    Permission.ROLES_PERMISSIONS_MANAGE,
    Permission.CLINIC_SETTINGS_UPDATE,
  )
  @ApiOperation({ summary: 'Reset role permissions to system defaults' })
  @ApiResponse({ status: 200, description: 'Permissions restored to default.' })
  resetRolePermissions(
    @Param('role') role: string,
    @CurrentUser() user: UserContext,
    @Query('clinicId') clinicId?: string,
  ) {
    const targetClinicId =
      user.role === UserRole.SUPER_ADMIN && clinicId
        ? clinicId
        : user.clinicId;
    if (!targetClinicId) {
      throw new BadRequestException('Clinic context is required.');
    }
    const roleEnum = role.toUpperCase() as UserRole;
    return this.permissionsService.resetRolePermissions(
      targetClinicId,
      roleEnum,
      user,
    );
  }
}
