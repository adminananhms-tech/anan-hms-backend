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
import { ConsultationsService } from '../services/consultations.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  StartConsultationDto,
  UpdateConsultationDto,
} from '@clinic-management/validation';

@ApiTags('Consultations')
@ApiBearerAuth()
@Controller('consultations')
export class ConsultationsController {
  constructor(private consultationsService: ConsultationsService) {}

  @Post()
  @RequirePermissions(Permission.CONSULTATION_CREATE)
  @ApiOperation({ summary: 'Initiate a new clinical consultation' })
  @ApiResponse({
    status: 201,
    description: 'Consultation successfully started.',
  })
  start(@CurrentUser() user: UserContext, @Body() dto: StartConsultationDto) {
    return this.appointmentsServiceStart(user, dto); // Wait, this is calling start. Let's make it this.consultationsService.start
  }

  private appointmentsServiceStart(
    user: UserContext,
    dto: StartConsultationDto,
  ) {
    return this.consultationsService.start(user, dto);
  }

  @Patch(':id')
  @RequirePermissions(Permission.CONSULTATION_UPDATE)
  @ApiOperation({ summary: 'Update parameters in the electronic health chart' })
  @ApiResponse({ status: 200, description: 'Consultation chart updated.' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateConsultationDto,
  ) {
    return this.consultationsService.update(id, user, dto);
  }

  @Post(':id/complete')
  @RequirePermissions(Permission.CONSULTATION_UPDATE)
  @ApiOperation({ summary: 'Finalize and complete consultation record' })
  @ApiResponse({
    status: 200,
    description: 'Consultation successfully completed.',
  })
  complete(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.consultationsService.complete(id, user);
  }

  @Get()
  @RequirePermissions(Permission.CONSULTATION_VIEW)
  @ApiOperation({ summary: 'List and filter clinical consultations records' })
  @ApiResponse({ status: 200, description: 'List of matching records.' })
  findAll(
    @CurrentUser() user: UserContext,
    @Query('patientId') patientId?: string,
    @Query('doctorId') doctorId?: string,
  ) {
    return this.consultationsService.findAll(user, patientId, doctorId);
  }

  @Get(':id')
  @RequirePermissions(Permission.CONSULTATION_VIEW)
  @ApiOperation({ summary: 'Get specific clinical chart details' })
  @ApiResponse({
    status: 200,
    description: 'Consultation record details found.',
  })
  @ApiResponse({ status: 404, description: 'Record not found.' })
  findOne(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.consultationsService.findOne(id, user);
  }
}
