import { Body, Controller, Delete, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNotFoundResponse, ApiTags } from '@nestjs/swagger';
import { CreateIncidentUpdateDto } from './dto/create-incident-update.dto.js';
import { IncidentUpdate } from './incident-update.entity.js';
import { IncidentsService } from './incidents.service.js';

@ApiTags('incidents')
@ApiNotFoundResponse({ description: 'Incident or update not found' })
@Controller('incidents/:id/updates')
export class IncidentsController {
  constructor(private readonly incidents: IncidentsService) {}

  /** Posts a message on an incident's timeline (admin). It does not open or resolve the incident. */
  @Post()
  @ApiCreatedResponse({ type: IncidentUpdate })
  addUpdate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateIncidentUpdateDto,
  ): Promise<IncidentUpdate> {
    return this.incidents.addUpdate(id, dto);
  }

  /** Removes a message, e.g. one posted by mistake (admin). */
  @Delete(':updateId')
  @HttpCode(204)
  deleteUpdate(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('updateId', ParseUUIDPipe) updateId: string,
  ): Promise<void> {
    return this.incidents.deleteUpdate(id, updateId);
  }
}
