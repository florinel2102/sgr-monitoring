import { Controller, Get } from '@nestjs/common';
import type { Device } from './device';
import { DevicesService } from './devices.service';

@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  list(): Promise<Device[]> {
    return this.devices.list();
  }
}
