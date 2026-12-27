/**
 * File: emergency.controller.ts
 *
 * Purpose:
 * HTTP controller exposing REST endpoints for Emergency Room (ER) triage, ESI 1-5 acuity queues,
 * Medico-Legal Case (MLC) registration, and patient disposition tracking.
 *
 * Why this file exists:
 * Exposes multi-tenant, RBAC-guarded endpoints for emergency physicians, triage nurses,
 * and trauma front-desk teams handling rapid intake and forensic intimation.
 *
 * Important:
 * - Multi-tenancy strictly enforced via `getClinicId(user)`.
 * - ESI Level 1 (Resuscitation) triggers highest prioritization.
 *
 * Related features:
 * Emergency Live Board, Trauma Resuscitation, Police Intimation Slips, Inpatient Admissions.
 */

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, UserContext } from '../../types';
import { EmergencyService } from '../services/emergency.service';
import { CreateEmergencyEncounterDto } from '../dto/create-emergency-encounter.dto';
import { UpdateEmergencyTriageDto } from '../dto/update-emergency-triage.dto';
import { UpdateDispositionDto } from '../dto/update-disposition.dto';
import { UpdateMlcDetailsDto } from '../dto/update-mlc-details.dto';

@ApiTags('Emergency & Trauma (ER)')
@ApiBearerAuth()
@Controller('emergency')
export class EmergencyController {
  constructor(private readonly emergencyService: EmergencyService) {}

  /**
   * Function: getClinicId
   *
   * Why:
   * Safely isolates clinic context from authenticated token.
   */
  private getClinicId(user: UserContext): string {
    if (!user.clinicId) {
      throw new BadRequestException(
        'Clinic context is required for Emergency operations.',
      );
    }
    return user.clinicId;
  }

  /**
   * Function: createEncounter
   *
   * Why:
   * Performs rapid intake and records initial ESI triage rating.
   */
  @Post('encounters')
  @RequirePermissions(Permission.EMERGENCY_TRIAGE_CREATE)
  @ApiOperation({
    summary: 'Register new emergency room patient with ESI triage level',
  })
  @ApiResponse({ status: 201, description: 'Emergency encounter created.' })
  async createEncounter(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateEmergencyEncounterDto,
  ) {
    return this.emergencyService.createEncounter(this.getClinicId(user), dto);
  }

  /**
   * Function: getEncounters
   *
   * Why:
   * Returns live emergency queue sorted by ESI urgency (Level 1 first).
   */
  @Get('encounters')
  @RequirePermissions(Permission.EMERGENCY_VIEW)
  @ApiOperation({ summary: 'List emergency encounters sorted by ESI acuity' })
  async getEncounters(
    @CurrentUser() user: UserContext,
    @Query('esiLevel') esiLevel?: string,
    @Query('disposition') disposition?: string,
    @Query('isMlc') isMlc?: string,
  ) {
    return this.emergencyService.getEncounters(this.getClinicId(user), {
      esiLevel: esiLevel ? parseInt(esiLevel, 10) : undefined,
      disposition,
      isMlc: isMlc !== undefined ? isMlc === 'true' : undefined,
    });
  }

  /**
   * Function: getEmergencySummary
   *
   * Why:
   * Aggregates real-time ER throughput: active patients, crash cases, MLC count.
   */
  @Get('summary')
  @RequirePermissions(Permission.EMERGENCY_VIEW)
  @ApiOperation({ summary: 'Get aggregate emergency department statistics' })
  async getEmergencySummary(@CurrentUser() user: UserContext) {
    return this.emergencyService.getEmergencySummary(this.getClinicId(user));
  }

  /**
   * Function: getEncounterById
   *
   * Why:
   * Retrieves full emergency encounter dossier by ID.
   */
  @Get('encounters/:id')
  @RequirePermissions(Permission.EMERGENCY_VIEW)
  @ApiOperation({ summary: 'Get full emergency encounter details by ID' })
  async getEncounterById(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
  ) {
    return this.emergencyService.getEncounterById(this.getClinicId(user), id);
  }

  /**
   * Function: updateTriage
   *
   * Why:
   * Updates patient ESI acuity level, bed assignment, or vital signs.
   */
  @Patch('encounters/:id/triage')
  @RequirePermissions(Permission.EMERGENCY_TRIAGE_CREATE)
  @ApiOperation({
    summary: 'Re-triage emergency patient or update crash vitals',
  })
  async updateTriage(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: UpdateEmergencyTriageDto,
  ) {
    return this.emergencyService.updateTriage(this.getClinicId(user), id, dto);
  }

  /**
   * Function: updateDisposition
   *
   * Why:
   * Records final ER disposition: admitted to ICU/ward, transferred, or discharged.
   */
  @Patch('encounters/:id/disposition')
  @RequirePermissions(Permission.EMERGENCY_TRIAGE_CREATE)
  @ApiOperation({ summary: 'Record final emergency disposition outcome' })
  async updateDisposition(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: UpdateDispositionDto,
  ) {
    return this.emergencyService.updateDisposition(
      this.getClinicId(user),
      id,
      dto,
    );
  }

  /**
   * Function: updateMlcDetails
   *
   * Why:
   * Updates Medico-Legal Case documentation, police station intimation, and injury details.
   */
  @Patch('encounters/:id/mlc')
  @RequirePermissions(Permission.EMERGENCY_MLC_MANAGE)
  @ApiOperation({
    summary: 'Update Medico-Legal Case (MLC) police documentation',
  })
  async updateMlcDetails(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: UpdateMlcDetailsDto,
  ) {
    return this.emergencyService.updateMlcDetails(
      this.getClinicId(user),
      id,
      dto,
    );
  }
}
