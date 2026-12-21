import QRCode from 'qrcode';
export function ticketQr(code:string) {
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(code))throw new Error('Invalid ticket');
  const {modules}=QRCode.create(code,{errorCorrectionLevel:'M'});
  const paths:string[]=[];
  for(let y=0;y<modules.size;y++)for(let x=0;x<modules.size;x++)if(modules.get(y,x))paths.push(`M${x+4} ${y+4}h1v1h-1z`);
  return {size:modules.size+8,path:paths.join('')};
}
