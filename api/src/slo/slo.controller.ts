import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SloDto } from './dto/slo-response.dto.js';
import { SloService } from './slo.service.js';

@ApiTags('slo')
@Controller('monitors/:id')
export class SloController {
  constructor(private readonly slo: SloService) {}

  /** Error budget over 30 days and burn rates over 5 m, 30 m, 1 h and 6 h. */
  @Get('slo')
  @ApiOkResponse({ type: SloDto })
  @ApiNotFoundResponse({ description: 'Monitor not found, or it has no SLO' })
  budget(@Param('id', ParseUUIDPipe) id: string): Promise<SloDto> {
    return this.slo.budget(id);
  }
}
