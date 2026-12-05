import { Module } from '@nestjs/common';
import { DbModule } from '../../db/db.module';
import { MqttModule } from '../../mqtt/mqtt.module';
import { DeviceEventsSubscriber } from './device-events.subscriber';
import { DeviceNotificationsController } from './device-notifications.controller';
import { DeviceNotificationsService } from './device-notifications.service';

@Module({
  imports: [DbModule, MqttModule],
  controllers: [DeviceNotificationsController],
  providers: [DeviceEventsSubscriber, DeviceNotificationsService],
})
export class DeviceEventsModule {}
