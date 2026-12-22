import 'reflect-metadata';
import {Worker,Job} from 'bullmq';
import IORedis from 'ioredis';
import {PrismaClient,ReturnType as DbReturnType} from '@prisma/client';
import {readFile} from 'fs/promises';
import * as XLSX from 'xlsx';
import {extractPdfPages} from './worker/pdf-extractor';
import {parseMarketplaceLabelText} from './worker/marketplace-parser';
import {normalize} from './worker/normalize';
const prisma=new PrismaClient();
const connection=new IORedis({host:process.env.REDIS_HOST||'localhost',port:Number(process.env.REDIS_PORT||6379),password:process.env.REDIS_PASSWORD||undefined,maxRetriesPerRequest:null});
async function processBatch(job:Job){const batch=await prisma.importBatch.findUnique({where:{id:job.data.batchId}});if(!batch)throw new Error('Batch not found');await prisma.importBatch.update({where:{id:batch.id},data:{status:'PROCESSING'}});
 try{
  if(batch.uploadType==='ORDER_LABELS'){
   const pages=await extractPdfPages(await readFile(batch.filePath));let count=0;
   for(const text of pages){const parsed=parseMarketplaceLabelText(text,batch.marketplace);if(!parsed?.subOrderId)continue;
    await prisma.order.upsert({where:{tenantId_marketplace_subOrderId:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:parsed.subOrderId}},create:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:parsed.subOrderId,orderId:parsed.orderId,buyerName:parsed.buyerName,normalizedBuyerName:normalize(parsed.buyerName),buyerAddress:parsed.buyerAddress,normalizedBuyerAddress:normalize(parsed.buyerAddress),buyerPhone:parsed.buyerPhone},update:{buyerName:parsed.buyerName,buyerAddress:parsed.buyerAddress}});
    const pending=await prisma.unmatchedReturnedOrder.findUnique({where:{tenantId_marketplace_subOrderId:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:parsed.subOrderId}}});
    if(pending){await prisma.orderReturnedBuyer.upsert({where:{tenantId_orderId:{tenantId:batch.tenantId,orderId:(await prisma.order.findUnique({where:{tenantId_marketplace_subOrderId:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:parsed.subOrderId}}}))!.id}},create:{tenantId:batch.tenantId,marketplace:batch.marketplace,buyerName:parsed.buyerName||'Unknown',normalizedBuyerName:normalize(parsed.buyerName),buyerAddress:parsed.buyerAddress,normalizedBuyerAddress:normalize(parsed.buyerAddress),orderId:(await prisma.order.findUnique({where:{tenantId_marketplace_subOrderId:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:parsed.subOrderId}}}))!.id,returnDate:pending.returnDate},update:{}});await prisma.unmatchedReturnedOrder.delete({where:{id:pending.id}});}
    count++;
   }
   await prisma.importBatch.update({where:{id:batch.id},data:{totalItems:pages.length,processedItems:count,status:'COMPLETED'}});
  } else {
   const wb=XLSX.read(await readFile(batch.filePath),{type:'buffer'}),sheet=wb.Sheets[wb.SheetNames[0]],rows:any[]=XLSX.utils.sheet_to_json(sheet,{defval:''});let processed=0;
   for(const row of rows){const sub=String(row['Sub Order ID']||row['sub_order_id']||row['Suborder Id']||'').trim();const rt=String(row['Return Type']||row['return_type']||'CUSTOMER RETURN').toLowerCase();if(!sub||rt.includes('rto'))continue;
    const order=await prisma.order.findUnique({where:{tenantId_marketplace_subOrderId:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:sub}}});
    if(order){await prisma.orderReturnedBuyer.upsert({where:{tenantId_orderId:{tenantId:batch.tenantId,orderId:order.id}},create:{tenantId:batch.tenantId,marketplace:batch.marketplace,buyerName:order.buyerName||'Unknown',normalizedBuyerName:order.normalizedBuyerName||'',buyerAddress:order.buyerAddress,normalizedBuyerAddress:order.normalizedBuyerAddress,orderId:order.id},update:{}});}
    else await prisma.unmatchedReturnedOrder.upsert({where:{tenantId_marketplace_subOrderId:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:sub}},create:{tenantId:batch.tenantId,marketplace:batch.marketplace,subOrderId:sub,returnType:DbReturnType.CUSTOMER_RETURN,rawData:row},update:{}});
    processed++;
   }
   await prisma.importBatch.update({where:{id:batch.id},data:{totalItems:rows.length,processedItems:processed,status:'COMPLETED'}});
  }
 }catch(e:any){await prisma.importBatch.update({where:{id:batch.id},data:{status:'FAILED',errorMessage:String(e?.message||e)}});throw e;}
}
const worker=new Worker(process.env.QUEUE_NAME||'order-processing',processBatch,{connection,concurrency:2});
worker.on('completed',j=>console.log('completed',j.id));worker.on('failed',(j,e)=>console.error('failed',j?.id,e));
process.on('SIGTERM',async()=>{await worker.close();await prisma.$disconnect();await connection.quit();});
