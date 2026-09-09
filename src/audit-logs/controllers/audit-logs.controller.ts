import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Response } from 'express';
import { AuditLogsService } from '../services/audit-logs.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  GetAuditLogsQueryDto,
  TriggerBackupDto,
} from '@clinic-management/validation';

@ApiTags('Audit Logs & Security Hardening')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private auditLogsService: AuditLogsService) {}

  // 1. Get Audit Trail Logs
  @Get()
  @RequirePermissions(Permission.AUDIT_LOG_VIEW)
  @ApiOperation({ summary: 'Get clinic audit trail records with filters' })
  async getAuditLogs(
    @CurrentUser() user: UserContext,
    @Query() query: GetAuditLogsQueryDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    return this.auditLogsService.getAuditLogs(clinicId, query);
  }

  // 2. Get 100% Security Posture & Hardening Radar
  @Get('security-posture')
  @RequirePermissions(Permission.AUDIT_LOG_VIEW)
  @ApiOperation({ summary: 'Get security posture, rate limiting, and defense indicators' })
  async getSecurityPosture(@CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    return this.auditLogsService.getSecurityPosture(clinicId);
  }

  // 3. Trigger Database Snapshot
  @Post('backup/trigger')
  @RequirePermissions(Permission.SECURITY_MANAGE)
  @ApiOperation({ summary: 'Generate encrypted database backup snapshot' })
  async triggerBackup(
    @CurrentUser() user: UserContext,
    @Body() dto: TriggerBackupDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    return this.auditLogsService.generateDatabaseBackup(clinicId, dto.includeAuditLogs ?? true);
  }

  // 4. Download Backup JSON File
  @Get('backup/download')
  @RequirePermissions(Permission.SECURITY_MANAGE)
  @ApiOperation({ summary: 'Download JSON encrypted backup snapshot' })
  async downloadBackup(
    @CurrentUser() user: UserContext,
    @Res() res: Response,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    const backupData = await this.auditLogsService.generateDatabaseBackup(clinicId, true);
    const filename = `clinic_backup_${clinicId}_${new Date().toISOString().split('T')[0]}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(JSON.stringify(backupData, null, 2));
  }
}
