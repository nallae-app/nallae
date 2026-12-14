// Approved A6 vector outlines. Keep installation backgrounds square and opaque.
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../',import.meta.url));
const dir = path.join(root,'web/icons/a6');
const store = path.join(root,process.argv[2] || 'store/A6');
const read = name => fs.readFile(path.join(dir,name+'.svg'),'utf8');
const [symbol,word] = await Promise.all(['symbol','word'].map(read));
const svg = (w,h,inside) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'">'+inside+'</svg>';
function layer(source,x,y,w,h){
  return source.trim().replace('<svg ', '<svg x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" ');
}
const label = dark => dark ? word.replaceAll('#142843','#fff7e9').replaceAll('#ee9600','#ffbf18') : word;
const header = dark => svg(291,94,layer(symbol,0,2,94,90)+layer(label(dark),105,17,186,60));
function icon(mode, dark=false) {
  const mono=mode==='mono', adapt=mode==='adapt'||mono, mask=mode==='mask';
  const bg=dark?'#11243D':'#FFF4DF';
  const shapes=layer(symbol,150,102,132,126)+layer(label(dark),114,237,204,66);
  const scale=adapt?1:mask?1.29:1.59;
  const art='<g transform="translate(216 216) scale('+scale+') translate(-216 -216)">'+shapes+'</g>';
  return svg(432,432,mono?art.replace(/fill="[^"]*"/g,'fill="#FFFFFF"'):'<rect width="432" height="432" fill="'+bg+'"/>'+art);
}
async function png(source,size,out){
  await fs.mkdir(path.dirname(out),{recursive:true});
  await sharp(Buffer.from(source),{density:256}).resize(size,size).png({compressionLevel:9}).toFile(out);
}
for (const dark of [false,true]) {
  await fs.writeFile(path.join(dir,dark?'header-dark.svg':'header.svg'),header(dark));
  await png(icon('app',dark),512,path.join(dir,dark?'icon-dark-512.png':'icon-512.png'));
  await png(icon('adapt',dark),432,path.join(store,'android-icons',dark?'drawable-night-nodpi':'drawable-nodpi','ic_launcher_foreground.png'));
}
await png(icon('mono'),432,path.join(store,'android-icons','drawable-nodpi','ic_launcher_monochrome.png'));
for(const [name,size] of [['icon-192',192],['apple-touch-icon',180],['maskable-512',512]]) {
  await png(icon(name==='maskable-512'?'mask':'app'),size,path.join(dir,name+'.png'));
}
await png(svg(100,100,layer(symbol,1,3,98,94)),32,path.join(dir,'favicon.png'));
await png(svg(100,100,layer(symbol.replaceAll('rgb(251,76,20)', '#ff7544'),1,3,98,94)),32,path.join(dir,'favicon-dark.png'));
await fs.copyFile(path.join(dir,'icon-512.png'),path.join(store,'icon-512.png'));
