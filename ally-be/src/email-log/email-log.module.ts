import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EMAIL_SEND_RECORDER } from 'src/aws/type/email-send-recorder';
import { AppConfigModule } from 'src/config/config.module';
import { EmailEventConsumer } from './consumer/email-event.consumer';
import { EmailLogController } from './controller/email-log.controller';
import { EmailLogEvent } from './entity/email-log-event.entity';
import { EmailLog } from './entity/email-log.entity';
import { EmailLogService } from './service/email-log.service';

/** Global so that `SESService`, below every other module, can find the recorder. */
@Global()
@Module({
  imports: [
    AppConfigModule,
    TypeOrmModule.forFeature([EmailLog, EmailLogEvent]),
  ],
  controllers: [EmailLogController],
  providers: [
    EmailLogService,
    EmailEventConsumer,
    { provide: EMAIL_SEND_RECORDER, useExisting: EmailLogService },
  ],
  exports: [EMAIL_SEND_RECORDER],
})
export class EmailLogModule {}
