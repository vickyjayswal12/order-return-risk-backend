import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
export async function extractPdfPages(data:Buffer):Promise<string[]>{
 const task=getDocument({data:new Uint8Array(data),useSystemFonts:true});const pdf=await task.promise;const out:string[]=[];
 for(let p=1;p<=pdf.numPages;p++){const page=await pdf.getPage(p);const content=await page.getTextContent();out.push(content.items.map((x:any)=>x.str||'').join(' '));}
 return out;
}
