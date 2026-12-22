import {Body,Controller,Post,BadRequestException} from '@nestjs/common';
import {PrismaService} from './prisma.service';
function norm(s:string){return (s||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();}
@Controller('screening')
export class ScreeningController{
 constructor(private prisma:PrismaService){}
 @Post('check')
 async check(@Body() body:any){
  if(!body.buyerName||!body.buyerAddress)throw new BadRequestException('buyerName and buyerAddress required');
  const tenantId=process.env.DEV_TENANT_ID;if(!tenantId)throw new BadRequestException('Set DEV_TENANT_ID');
  const marketplace=body.marketplace||'MEESHO',name=norm(body.buyerName),address=norm(body.buyerAddress);
  const rows=await this.prisma.orderReturnedBuyer.findMany({where:{tenantId,marketplace,OR:[{normalizedBuyerName:{contains:name}},{normalizedBuyerAddress:{contains:address}}]},take:100});
  const grouped=new Map<string,any>();
  for(const r of rows){const key=r.normalizedBuyerName+'|'+(r.normalizedBuyerAddress||'');if(!grouped.has(key)){const orders=await this.prisma.order.findMany({where:{tenantId,marketplace,returnedBuyerLinks:{some:{id:r.id}}}});grouped.set(key,{buyerName:r.buyerName,buyerAddress:r.buyerAddress,totalOrders:orders.length,returnedOrders:orders.length,matchReason:r.normalizedBuyerName===name?'NAME':'ADDRESS',returnedOrderDetails:orders.map(o=>({subOrderId:o.subOrderId,orderId:o.orderId}))});}}
  return {matches:[...grouped.values()]};
 }
}
