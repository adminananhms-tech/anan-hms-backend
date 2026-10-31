import {
  Controller,
  Get,
  Post,
  Patch,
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
import { RevenueControlService } from '../services/revenue-control.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  UpdateRevenueIssueDto,
  RunRevenueAuditDto,
} from '@clinic-management/validation';

@ApiTags('Revenue Control & Leakage Detection')
@ApiBearerAuth()
@Controller('revenue-control')
export class RevenueControlController {
  constructor(private revenueControlService: RevenueControlService) {}

  @Get('summary')
  @RequirePermissions(Permission.REVENUE_AUDIT_VIEW)
  @ApiOperation({
    summary:
      'Get clinic financial reconciliation KPIs & potential leakage breakdown',
  })
  @ApiResponse({
    status: 200,
    description: 'Revenue summary and issue counts.',
  })
  getAuditSummary(@CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.revenueControlService.getAuditSummary(clinicId);
  }

  @Post('audit/run')
  @RequirePermissions(Permission.REVENUE_AUDIT_MANAGE)
  @ApiOperation({
    summary: 'Execute real-time revenue leakage detection rules engine scan',
  })
  @ApiResponse({ status: 200, description: 'Audit execution results.' })
  runAudit(@CurrentUser() user: UserContext, @Body() dto: RunRevenueAuditDto) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.revenueControlService.runAudit(clinicId, dto);
  }

  @Get('issues')
  @RequirePermissions(Permission.REVENUE_AUDIT_VIEW)
  @ApiOperation({ summary: 'List and filter detected revenue leakage issues' })
  @ApiResponse({ status: 200, description: 'List of revenue leakage issues.' })
  findAllIssues(
    @CurrentUser() user: UserContext,
    @Query('status') status?: string,
    @Query('issueType') issueType?: string,
    @Query('search') search?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.revenueControlService.findAllIssues(clinicId, {
      status,
      issueType,
      search,
    });
  }

  @Patch('issues/:id')
  @RequirePermissions(Permission.REVENUE_AUDIT_MANAGE)
  @ApiOperation({
    summary: 'Update issue status and document resolution/justification',
  })
  @ApiResponse({ status: 200, description: 'Issue updated successfully.' })
  updateIssue(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateRevenueIssueDto,
  ) {
    const clinicId = user.clinicId;
    const userId = user.id;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.revenueControlService.updateIssue(id, clinicId, userId, dto);
  }

  @Post('issues/:id/quick-bill')
  @RequirePermissions(Permission.REVENUE_AUDIT_MANAGE)
  @ApiOperation({
    summary:
      'One-click generate recovery invoice for unbilled consultation or lab',
  })
  @ApiResponse({
    status: 201,
    description: 'Invoice created and issue resolved.',
  })
  quickBill(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    const userId = user.id;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.revenueControlService.quickBillUnbilledItem(
      id,
      clinicId,
      userId,
    );
  }
}
