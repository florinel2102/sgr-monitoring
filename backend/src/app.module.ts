import { Module } from '@nestjs/common';
import { CommandsModule } from './features/commands/commands.module';
import { DevicesModule } from './features/devices/devices.module';
import { DeviceEventsModule } from './features/events/device-events.module';
import { TelemetryModule } from './features/telemetry/telemetry.module';

@Module({
  imports: [DevicesModule, TelemetryModule, CommandsModule, DeviceEventsModule],
})
export class AppModule {}
