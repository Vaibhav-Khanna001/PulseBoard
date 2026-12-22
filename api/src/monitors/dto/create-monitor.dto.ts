import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DNS_RECORD_TYPES,
  MONITOR_LIMITS as L,
  MONITOR_METHODS,
  MONITOR_TYPES,
} from '../monitor.types.js';
import type { DnsRecordType, MonitorMethod, MonitorType } from '../monitor.types.js';
import { SLO_LIMITS } from '../../slo/slo.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// A blank field in the form means "no webhook".
const blankToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : trim({ value });

export class CreateMonitorDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(L.nameMaxLength)
  name: string;

  @ApiPropertyOptional({ enum: MONITOR_TYPES, default: 'HTTP' })
  @IsOptional()
  @IsIn([...MONITOR_TYPES])
  type?: MonitorType;

  /**
   * The target, in the form the type needs: an http(s) URL (HTTP, KEYWORD, JSON), an
   * https URL (TLS), `host:port` (TCP) or a hostname (DNS). Not used by HEARTBEAT.
   * Checked against the type by monitorConfigErrors().
   */
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  url?: string;

  /** Optional section on the dashboard and status page. Blank means none. */
  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(L.groupMaxLength)
  @ApiPropertyOptional({ type: 'string', nullable: true })
  groupName?: string | null;

  /** KEYWORD: text the response body must contain. */
  @IsOptional()
  @IsString()
  @MaxLength(L.keywordMaxLength)
  @ApiPropertyOptional({ type: 'string', nullable: true })
  keyword?: string | null;

  /** JSON: dotted path into the response, e.g. `status.indicator`. */
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @ApiPropertyOptional({ type: 'string', nullable: true })
  jsonPath?: string | null;

  /** JSON: the value expected at jsonPath, compared as text. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @ApiPropertyOptional({ type: 'string', nullable: true })
  jsonExpected?: string | null;

  @ApiPropertyOptional({ enum: DNS_RECORD_TYPES, default: 'A' })
  @IsOptional()
  @IsIn([...DNS_RECORD_TYPES])
  dnsRecordType?: DnsRecordType;

  /** DNS: when set, one of the answers must equal this. Blank means any answer. */
  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @ApiPropertyOptional({ type: 'string', nullable: true })
  dnsExpected?: string | null;

  /** TLS: down when the certificate expires in fewer days than this (default 14). */
  @IsOptional()
  @IsInt()
  @Min(L.tlsMinDays.min)
  @Max(L.tlsMinDays.max)
  @ApiPropertyOptional({ type: 'integer' })
  tlsMinDays?: number;

  @ApiPropertyOptional({ enum: MONITOR_METHODS, default: 'GET' })
  @IsOptional()
  @IsIn([...MONITOR_METHODS])
  method?: MonitorMethod;

  @IsOptional()
  @IsInt()
  @Min(L.intervalSeconds.min)
  @Max(L.intervalSeconds.max)
  @ApiPropertyOptional({ type: 'integer' })
  intervalSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(L.timeoutMs.min)
  @Max(L.timeoutMs.max)
  @ApiPropertyOptional({ type: 'integer' })
  timeoutMs?: number;

  /** Exact status code that counts as up. Omit or send null to accept any status below 400. */
  @IsOptional()
  @IsInt()
  @Min(L.expectedStatus.min)
  @Max(L.expectedStatus.max)
  @ApiPropertyOptional({ type: 'integer', nullable: true })
  expectedStatus?: number | null;

  @IsOptional()
  @IsInt()
  @Min(L.failureThreshold.min)
  @Max(L.failureThreshold.max)
  @ApiPropertyOptional({ type: 'integer' })
  failureThreshold?: number;

  /** Successful checks slower than this (ms) count as slow; null turns DEGRADED off. */
  @IsOptional()
  @IsInt()
  @Min(L.degradedThresholdMs.min)
  @Max(L.degradedThresholdMs.max)
  @ApiPropertyOptional({ type: 'integer', nullable: true })
  degradedThresholdMs?: number | null;

  /** Availability objective in percent over 30 days (90–99.999). null removes the SLO. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3, allowNaN: false, allowInfinity: false })
  @Min(SLO_LIMITS.min)
  @Max(SLO_LIMITS.max)
  @ApiPropertyOptional({ type: 'number', nullable: true, example: 99.9 })
  sloTarget?: number | null;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  /** Notification channels that receive this monitor's alerts; [] turns alerts off. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  channelIds?: string[];
}
