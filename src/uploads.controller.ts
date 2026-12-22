import {Controller,Post,Get,Param,UploadedFile,UseInterceptors,Body,BadRequestException,NotFoundException} from '@nestjs/common';
import {FileInterceptor} from '@nestjs/platform-express';
import {InjectQueue} from '@nestjs/bullmq';
import {Queue} from 'bullmq';
import {diskStorage} from 'multer';
import {extname} from 'path';
import {randomUUID} from 'crypto';
import {PrismaService} from './prisma.service';

@Controller('uploads')
export class UploadsController{
 constructor(private prisma:PrismaService,@InjectQueue(process.env.QUEUE_NAME||'order-processing') private queue:Queue){}
 @Post()
 @UseInterceptors(FileInterceptor('file',{storage:diskStorage({destination:process.env.UPLOAD_DIR||'./uploads',filename:(_r,f,cb)=>cb(null,randomUUID()+extname(f.originalname))}),limits:{fileSize:Number(process.env.MAX_FILE_SIZE_MB||100)*1024*1024}}))
 async upload(@UploadedFile() file:Express.Multer.File,@Body() body:any){
  if(!file)throw new BadRequestException('file is required');
  const type=body.type,marketplace=body.marketplace;
  if(!['ORDER_LABELS','RETURN_EXCEL'].includes(type))throw new BadRequestException('Invalid upload type');
  if(!['MEESHO','FLIPKART','AMAZON'].includes(marketplace))throw new BadRequestException('Invalid marketplace');
  if(type==='ORDER_LABELS'&&extname(file.originalname).toLowerCase()!=='.pdf')throw new BadRequestException('Order labels must be PDF');
  if(type==='RETURN_EXCEL'&&!['.xlsx','.xls'].includes(extname(file.originalname).toLowerCase()))throw new BadRequestException('Return file must be Excel');
  const tenantId=process.env.DEV_TENANT_ID;
  if(!tenantId)throw new BadRequestException('Set DEV_TENANT_ID in backend .env for local MVP');
  const batch=await this.prisma.importBatch.create({data:{tenantId,marketplace,uploadType:type,fileName:file.originalname,filePath:file.path}});
  await this.queue.add('process-upload',{batchId:batch.id},{jobId:batch.id,attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:1000,removeOnFail:5000});
  return {id:batch.id,status:batch.status,fileName:batch.fileName};
 }
 @Get(':id')
 async get(@Param('id') id:string){const tenantId=process.env.DEV_TENANT_ID;const b=await this.prisma.importBatch.findFirst({where:{id,tenantId}});if(!b)throw new NotFoundException();return b;}
}
