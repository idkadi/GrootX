'use strict';
const { createCanvas, loadImage } = require('canvas');
const renderCard = require('./renderCard');
const WIDTH=264, HEIGHT=374, GAP=12, PAD=12;
function wrapName(ctx,name,maxWidth){
 const words=String(name||'Unknown').split(/\s+/),lines=[];let line='';
 for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;}
 if(line)lines.push(line);return lines;
}
async function seriesGrid(cards, ownedById, season, event, page){
 const canvas=createCanvas(PAD*2+4*WIDTH+3*GAP,PAD*2+2*HEIGHT+GAP),ctx=canvas.getContext('2d');
 ctx.fillStyle='#151515';ctx.fillRect(0,0,canvas.width,canvas.height);
 const visible=cards.slice(page*8,page*8+8);
 for(let i=0;i<visible.length;i++){
  const card=visible[i],owned=ownedById.get(String(card.id)),x=PAD+(i%4)*(WIDTH+GAP),y=PAD+Math.floor(i/4)*(HEIGHT+GAP);
  if(owned){
   const buffer=await renderCard({...card,season,event:card.event||event||null},owned.serial??owned.serialNumber??'?',{...owned,season,event:card.event||event||null});
   ctx.drawImage(await loadImage(buffer),x,y,WIDTH,HEIGHT);
  }else{
   ctx.fillStyle='#000000';ctx.fillRect(x,y,WIDTH,HEIGHT);
   let fontSize=23,lines;
   do{ctx.font=`${fontSize}px Oswald`;lines=wrapName(ctx,card.name,WIDTH-24);fontSize--;}while(fontSize>10&&(lines.length>5||lines.some(line=>ctx.measureText(line).width>WIDTH-24)));
   ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.textBaseline='middle';
   lines.forEach((line,j)=>ctx.fillText(line,x+WIDTH/2,y+HEIGHT/2+(j-(lines.length-1)/2)*(fontSize+8),WIDTH-24));
  }
 }
 return canvas.toBuffer('image/png');
}
module.exports={seriesGrid,wrapName};
