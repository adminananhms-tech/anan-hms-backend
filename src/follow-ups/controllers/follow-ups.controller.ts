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
import { FollowUpsService } from '../services/follow-ups.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  CreateFollowUpDto,
  UpdateFollowUpDto,
} from '@clinic-management/validation';

@ApiTags('FollowUps')
@ApiBearerAuth()
@Controller('follow-ups')
export class FollowUpsController {
  constructor(private followUpsService: FollowUpsService) {}

  @Post()
  @RequirePermissions(Permission.FOLLOWUP_UPDATE)
  @ApiOperation({ summary: 'Schedule a new patient follow-up' })
  @ApiResponse({ status: 201, description: 'Follow-up scheduled.' })
  create(@CurrentUser() user: UserContext, @Body() dto: CreateFollowUpDto) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.followUpsService.create(clinicId, dto);
  }

  @Get()
  @RequirePermissions(Permission.FOLLOWUP_VIEW)
  @ApiOperation({ summary: 'List and filter scheduled follow-ups' })
  @ApiResponse({ status: 200, description: 'List of follow-ups.' })
  findAll(
    @CurrentUser() user: UserContext,
    @Query('patientId') patientId?: string,
    @Query('doctorId') doctorId?: string,
    @Query('status') status?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.followUpsService.findAll(clinicId, {
      patientId,
      doctorId,
      status,
    });
  }

  @Get(':id')
  @RequirePermissions(Permission.FOLLOWUP_VIEW)
  @ApiOperation({ summary: 'Retrieve follow-up details by ID' })
  @ApiResponse({ status: 200, description: 'Follow-up details.' })
  findOne(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.followUpsService.findOne(id, clinicId);
  }

  @Patch(':id')
  @RequirePermissions(Permission.FOLLOWUP_UPDATE)
  @ApiOperation({ summary: 'Update follow-up status or schedule details' })
  @ApiResponse({ status: 200, description: 'Follow-up updated.' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateFollowUpDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.followUpsService.update(id, clinicId, dto);
  }
}
