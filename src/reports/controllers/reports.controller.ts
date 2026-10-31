import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { ReportsService } from '../services/reports.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  UserContext,
  Permission,
  AnalyticsPeriod,
} from '@clinic-management/types';
import { GetReportQueryDto } from '@clinic-management/validation';

@ApiTags('Reports & Executive Analytics')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private reportsService: ReportsService) {}

  // 1. Executive Summary & Full Aggregated Report
  @Get('summary')
  @RequirePermissions(Permission.REPORT_VIEW)
  @ApiOperation({
    summary: 'Get full executive clinic report across all dimensions',
  })
  async getExecutiveReport(
    @CurrentUser() user: UserContext,
    @Query() query: GetReportQueryDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    return this.reportsService.getExecutiveReport(
      clinicId,
      (query.period as AnalyticsPeriod) || 'ALL',
      query.startDate,
      query.endDate,
    );
  }

  // 2. CSV Data Export
  @Get('export/csv')
  @RequirePermissions(Permission.REPORT_VIEW)
  @ApiOperation({
    summary: 'Export analytical ledger data as CSV file download',
  })
  async exportCsv(
    @CurrentUser() user: UserContext,
    @Query('reportType')
    reportType:
      'FINANCIALS' | 'PATIENTS' | 'APPOINTMENTS' | 'DOCTORS' | 'LEAKAGE',
    @Query('period') period: AnalyticsPeriod,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Res() res: Response,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    const csvData = await this.reportsService.generateCsvExport(
      clinicId,
      reportType || 'FINANCIALS',
      period || 'ALL',
      startDate,
      endDate,
    );

    const filename = `${reportType?.toLowerCase() || 'clinic'}_report_${new Date().toISOString().split('T')[0]}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csvData);
  }
}
