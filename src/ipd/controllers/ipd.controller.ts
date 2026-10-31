import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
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
import { IpdService } from '../services/ipd.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  CreateRoomDto,
  CreateBedDto,
  UpdateBedStatusDto,
  CreateAdmissionDto,
  CreateIpdDailyLogDto,
  DischargePatientDto,
} from '@clinic-management/validation';

@ApiTags('Inpatient (IPD)')
@ApiBearerAuth()
@Controller('ipd')
export class IpdController {
  constructor(private ipdService: IpdService) {}

  // ==========================================
  // ROOMS
  // ==========================================
  @Post('rooms')
  @RequirePermissions(Permission.IPD_CREATE)
  @ApiOperation({ summary: 'Create a new clinic room / ward' })
  @ApiResponse({ status: 201, description: 'Room created successfully.' })
  createRoom(@CurrentUser() user: UserContext, @Body() dto: CreateRoomDto) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.createRoom(clinicId, dto);
  }

  @Get('rooms')
  @RequirePermissions(Permission.IPD_VIEW)
  @ApiOperation({ summary: 'List all rooms and their beds' })
  @ApiResponse({ status: 200, description: 'List of rooms.' })
  findAllRooms(@CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.findAllRooms(clinicId);
  }

  @Delete('rooms/:id')
  @RequirePermissions(Permission.IPD_UPDATE)
  @ApiOperation({ summary: 'Delete room' })
  @ApiResponse({ status: 200, description: 'Room deleted.' })
  deleteRoom(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.deleteRoom(id, clinicId);
  }

  // ==========================================
  // BEDS
  // ==========================================
  @Post('beds')
  @RequirePermissions(Permission.IPD_CREATE)
  @ApiOperation({ summary: 'Add a new bed to a room' })
  @ApiResponse({ status: 201, description: 'Bed created successfully.' })
  createBed(@CurrentUser() user: UserContext, @Body() dto: CreateBedDto) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.createBed(clinicId, dto);
  }

  @Get('beds')
  @RequirePermissions(Permission.IPD_VIEW)
  @ApiOperation({ summary: 'List all beds and occupancy status' })
  @ApiResponse({ status: 200, description: 'List of beds.' })
  findAllBeds(
    @CurrentUser() user: UserContext,
    @Query('roomId') roomId?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.findAllBeds(clinicId, roomId);
  }

  @Patch('beds/:id/status')
  @RequirePermissions(Permission.IPD_UPDATE)
  @ApiOperation({ summary: 'Update bed status (AVAILABLE, MAINTENANCE)' })
  @ApiResponse({ status: 200, description: 'Bed status updated.' })
  updateBedStatus(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateBedStatusDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.updateBedStatus(id, clinicId, dto);
  }

  // ==========================================
  // ADMISSIONS
  // ==========================================
  @Post('admissions')
  @RequirePermissions(Permission.IPD_CREATE)
  @ApiOperation({ summary: 'Admit a patient to an available bed' })
  @ApiResponse({ status: 201, description: 'Patient admitted successfully.' })
  admitPatient(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateAdmissionDto,
  ) {
    const clinicId = user.clinicId;
    const doctorId = user.id;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.admitPatient(clinicId, doctorId, dto);
  }

  @Get('admissions')
  @RequirePermissions(Permission.IPD_VIEW)
  @ApiOperation({ summary: 'List inpatient admissions' })
  @ApiResponse({ status: 200, description: 'List of admissions.' })
  findAllAdmissions(
    @CurrentUser() user: UserContext,
    @Query('status') status?: string,
    @Query('patientId') patientId?: string,
    @Query('doctorId') doctorId?: string,
    @Query('search') search?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.findAllAdmissions(clinicId, {
      status,
      patientId,
      doctorId,
      search,
    });
  }

  @Get('admissions/:id')
  @RequirePermissions(Permission.IPD_VIEW)
  @ApiOperation({ summary: 'Get details of single admission file' })
  @ApiResponse({ status: 200, description: 'Detailed admission file.' })
  findOneAdmission(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.findOneAdmission(id, clinicId);
  }

  @Post('admissions/:id/daily-logs')
  @RequirePermissions(Permission.IPD_UPDATE)
  @ApiOperation({
    summary: 'Log daily doctor rounds, nursing notes, vitals, or procedures',
  })
  @ApiResponse({ status: 201, description: 'Inpatient daily log created.' })
  addDailyLog(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: CreateIpdDailyLogDto,
  ) {
    const clinicId = user.clinicId;
    const doctorId = user.id;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.addDailyLog(id, clinicId, doctorId, dto);
  }

  @Post('admissions/:id/discharge')
  @RequirePermissions(Permission.IPD_DISCHARGE)
  @ApiOperation({
    summary:
      'Discharge inpatient, free bed, calculate stay & create final invoice',
  })
  @ApiResponse({
    status: 200,
    description: 'Patient discharged and summary published.',
  })
  dischargePatient(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: DischargePatientDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');
    return this.ipdService.dischargePatient(id, clinicId, dto);
  }
}
