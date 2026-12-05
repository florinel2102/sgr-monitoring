import { Module } from '@nestjs/common';
import { DbModule } from '../../db/db.module';
import { MqttModule } from '../../mqtt/mqtt.module';
import { TelemetryService } from './telemetry.service';
import { TelemetrySubscriber } from './telemetry.subscriber';

@Module({
  imports: [DbModule, MqttModule],
  providers: [TelemetryService, TelemetrySubscriber],
})
export class TelemetryModule {}
