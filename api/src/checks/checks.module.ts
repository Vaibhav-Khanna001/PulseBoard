import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CheckResult } from './check-result.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([CheckResult])],
  exports: [TypeOrmModule],
})
export class ChecksModule {}
