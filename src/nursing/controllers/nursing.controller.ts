/**
 * File: nursing.controller.ts
 *
 * Purpose:
 * HTTP REST endpoints for the Nursing Workstation, MAR, TPR Curves, and SBAR Handovers.
 *
 * Why this file exists:
 * Exposes multi-tenant, RBAC-guarded endpoints for bedside dose administration,
 * temperature/pulse/respiration charting, and inter-shift clinical handovers.
 *
 * Important:
 * - Extracts `clinicId` and `user.id` from authenticated token context.
 *
 * Related features:
 * Web Nursing Hub, Mobile Bedside MAR, Inpatient Admissions
 */

import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { NursingService } from '../services/nursing.service';
import { CreateMedicationScheduleDto } from '../dto/create-medication-schedule.dto';
import { AdministerMedicationDto } from '../dto/administer-medication.dto';
import { CreateShiftHandoverDto } from '../dto/create-shift-handover.dto';
import { RecordTprVitalsDto } from '../dto/record-tpr-vitals.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, UserContext } from '../../types';

@ApiTags('Nursing')
@ApiBearerAuth()
@Controller('nursing')
export class NursingController {
  constructor(private readonly nursingService: NursingService) {}

  private getClinicId(user: UserContext): string {
    if (!user.clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }
    return user.clinicId;
  }

  /**
   * Function: getMedicationSchedules
   *
   * Why:
   * Retrieves active medication administration schedules for inpatients with real-time overdue alerts.
   *
   * Business rule:
   * Requires `NURSE_MAR_VIEW` permission.
   */
  @Get('schedules')
  @ApiOperation({ summary: 'Get inpatient medication schedules (MAR)' })
  @ApiResponse({ status: 200, description: 'List of scheduled doses' })
  @RequirePermissions(Permission.NURSE_MAR_VIEW)
  async getMedicationSchedules(
    @CurrentUser() user: UserContext,
    @Query('admissionId') admissionId?: string,
    @Query('status') status?: string,
  ) {
    return this.nursingService.getMedicationSchedules(
      this.getClinicId(user),
      admissionId,
      status,
    );
  }

  /**
   * Function: createMedicationSchedule
   *
   * Why:
   * Schedules a new medication dosage for an inpatient admission.
   *
   * Business rule:
   * Requires `NURSE_MAR_ADMINISTER` permission.
   */
  @Post('schedules')
  @ApiOperation({ summary: 'Schedule a new medication dose' })
  @ApiResponse({ status: 201, description: 'Schedule created successfully' })
  @RequirePermissions(Permission.NURSE_MAR_ADMINISTER)
  async createMedicationSchedule(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateMedicationScheduleDto,
  ) {
    return this.nursingService.createMedicationSchedule(
      this.getClinicId(user),
      dto,
    );
  }

  /**
   * Function: administerDose
   *
   * Why:
   * Records that a dose was given, held, or refused at the bedside by a nurse.
   *
   * Business rule:
   * Requires `NURSE_MAR_ADMINISTER` permission.
   */
  @Post('schedules/:id/administer')
  @ApiOperation({ summary: 'Administer, hold, or refuse a scheduled dose' })
  @ApiResponse({ status: 200, description: 'Dose signed off' })
  @RequirePermissions(Permission.NURSE_MAR_ADMINISTER)
  async administerDose(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: AdministerMedicationDto,
  ) {
    return this.nursingService.administerDose(
      this.getClinicId(user),
      id,
      user.id,
      dto,
    );
  }

  /**
   * Function: getTprVitalsHistory
   *
   * Why:
   * Retrieves chronological vitals history for an admission for graphic curve plotting.
   *
   * Business rule:
   * Requires `NURSE_MAR_VIEW` permission.
   */
  @Get('tpr/:admissionId')
  @ApiOperation({ summary: 'Get graphic TPR vitals timeseries' })
  @ApiResponse({ status: 200, description: 'Vitals timeseries points' })
  @RequirePermissions(Permission.NURSE_MAR_VIEW)
  async getTprVitalsHistory(
    @CurrentUser() user: UserContext,
    @Param('admissionId') admissionId: string,
  ) {
    return this.nursingService.getTprVitalsHistory(
      this.getClinicId(user),
      admissionId,
    );
  }

  /**
   * Function: recordTprVitals
   *
   * Why:
   * Records bedside TPR vitals into the inpatient log.
   *
   * Business rule:
   * Requires `NURSE_MAR_ADMINISTER` permission.
   */
  @Post('tpr')
  @ApiOperation({ summary: 'Record bedside TPR vitals' })
  @ApiResponse({ status: 201, description: 'Vitals logged' })
  @RequirePermissions(Permission.NURSE_MAR_ADMINISTER)
  async recordTprVitals(
    @CurrentUser() user: UserContext,
    @Body() dto: RecordTprVitalsDto,
  ) {
    return this.nursingService.recordTprVitals(
      this.getClinicId(user),
      user.id,
      dto,
    );
  }

  /**
   * Function: getShiftHandovers
   *
   * Why:
   * Retrieves SBAR shift handovers for ward teams to review prior shift alerts.
   *
   * Business rule:
   * Requires `NURSE_HANDOVER` permission.
   */
  @Get('handovers')
  @ApiOperation({ summary: 'Get nurse shift handover reports' })
  @ApiResponse({ status: 200, description: 'List of shift handovers' })
  @RequirePermissions(Permission.NURSE_HANDOVER)
  async getShiftHandovers(
    @CurrentUser() user: UserContext,
    @Query('wardName') wardName?: string,
    @Query('limit') limit?: string,
  ) {
    return this.nursingService.getShiftHandovers(
      this.getClinicId(user),
      wardName,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  /**
   * Function: createShiftHandover
   *
   * Why:
   * Registers a new SBAR shift handover note by the outgoing nurse at shift change.
   *
   * Business rule:
   * Requires `NURSE_HANDOVER` permission.
   */
  @Post('handovers')
  @ApiOperation({ summary: 'Submit an SBAR shift handover note' })
  @ApiResponse({ status: 201, description: 'Shift handover submitted' })
  @RequirePermissions(Permission.NURSE_HANDOVER)
  async createShiftHandover(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateShiftHandoverDto,
  ) {
    return this.nursingService.createShiftHandover(
      this.getClinicId(user),
      user.id,
      dto,
    );
  }

  /**
   * Function: acknowledgeShiftHandover
   *
   * Why:
   * Acknowledges receipt of a shift handover note by the incoming nurse on duty.
   *
   * Business rule:
   * Requires `NURSE_HANDOVER` permission.
   */
  @Post('handovers/:id/acknowledge')
  @ApiOperation({ summary: 'Acknowledge an SBAR shift handover note' })
  @ApiResponse({ status: 200, description: 'Shift handover acknowledged' })
  @RequirePermissions(Permission.NURSE_HANDOVER)
  async acknowledgeShiftHandover(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
  ) {
    return this.nursingService.acknowledgeShiftHandover(
      this.getClinicId(user),
      id,
      user.id,
    );
  }
}
