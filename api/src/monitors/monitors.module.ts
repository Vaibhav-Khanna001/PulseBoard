import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Monitor } from './monitor.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Monitor])],
  exports: [TypeOrmModule],
})
export class MonitorsModule {}
