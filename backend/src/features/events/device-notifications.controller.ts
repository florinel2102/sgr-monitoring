import { Controller, Get, Header } from '@nestjs/common';
import { DeviceNotificationsService } from './device-notifications.service';
import type { DeviceNotification } from './device-notifications.service';

@Controller('devices/notifications')
export class DeviceNotificationsController {
  constructor(private readonly notifications: DeviceNotificationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Promise<DeviceNotification[]> {
    return this.notifications.list();
  }
}
