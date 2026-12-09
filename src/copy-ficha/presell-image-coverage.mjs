// Estimativa geométrica da camada proporcional da prévia com FAQ fechado.
export function evaluateImageCoverage({width,height,imageWidth,imageHeight,x=50,y=50,zoom=100}) {
  const values=[width,height,imageWidth,imageHeight,x,y,zoom];
  if(values.some(n=>!Number.isFinite(n)) || width<=0 || height<=0 || imageWidth<=0 || imageHeight<=0 || x< -100 || x>100 || y<0 || y>100 || zoom<50 || zoom>300) return null;
  const fit=Math.min(width/imageWidth,height/imageHeight),baseWidth=imageWidth*fit,baseHeight=imageHeight*fit;
  const dx=(x-50)*width/100,dy=(y-50)*height/100,scale=zoom/100;
  const uncovered={left:Math.max(0,(width-baseWidth*scale)/2+dx),right:Math.max(0,(width-baseWidth*scale)/2-dx),top:Math.max(0,(height-baseHeight*scale)/2+dy),bottom:Math.max(0,(height-baseHeight*scale)/2-dy)};
  const required=Math.max((width+2*Math.abs(dx))/baseWidth,(height+2*Math.abs(dy))/baseHeight)*100;
  const suggested=Math.ceil(required+0.05);
  return {uncovered,hasGap:Object.values(uncovered).some(v=>v>0.01),suggestedZoom:suggested>zoom&&suggested<=300?suggested:null};
}
