/**
 * IMPORTANT: marketplace label layouts vary. These are deliberately conservative
 * starter parsers. Replace with tested parsers using real seller-provided samples.
 * No OCR is performed; pages without selectable text are skipped and should be
 * surfaced for manual review.
 */
export function parseMarketplaceLabelText(text:string,marketplace:string){
 if(!text||!text.trim())return null;
 const sub= text.match(/(?:sub\s*order\s*(?:id)?|suborder\s*id)\s*[:#-]?\s*([A-Z0-9-]+)/i);
 const order=text.match(/(?:order\s*id)\s*[:#-]?\s*([A-Z0-9-]+)/i);
 const phone=text.match(/(?:\+91[- ]?)?[6-9]\d{9}/);
 const buyer=text.match(/(?:ship\s*to|buyer|customer)\s*[:\n-]+\s*([A-Z][A-Za-z .]{2,60})/i);
 return {subOrderId:sub?.[1]?.trim(),orderId:order?.[1]?.trim(),buyerName:buyer?.[1]?.trim()||null,buyerAddress:null,buyerPhone:phone?.[0]||null,marketplace};
}
