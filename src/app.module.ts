import {Module} from '@nestjs/common';
import {ConfigModule} from '@nestjs/config';
import {BullModule} from '@nestjs/bullmq';
import {PrismaService} from './prisma.service';
import {UploadsController} from './uploads.controller';
import {ScreeningController} from './screening.controller';
@Module({imports:[ConfigModule.forRoot({isGlobal:true}),BullModule.forRoot({connection:{host:process.env.REDIS_HOST||'localhost',port:Number(process.env.REDIS_PORT||6379),password:process.env.REDIS_PASSWORD||undefined}}),BullModule.registerQueue({name:process.env.QUEUE_NAME||'order-processing'})],controllers:[UploadsController,ScreeningController],providers:[PrismaService]})
export class AppModule {}
