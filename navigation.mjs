export function insideRoom(x,z,polygon){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [a,b]=polygon[i];
    const [c,d]=polygon[j];
    if((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}

export function canOccupy(x,z,layout,radius=.135){
  const circle=[[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius],
    [radius*.707,radius*.707],[-radius*.707,radius*.707],
    [radius*.707,-radius*.707],[-radius*.707,-radius*.707]];
  if(circle.some(([ox,oz])=>!insideRoom(x+ox,z+oz,layout.floor))) return false;
  return !layout.obstacles.some(([a,b,c,d])=>{
    const xx=Math.max(a,Math.min(x,c));
    const zz=Math.max(b,Math.min(z,d));
    return (x-xx)**2+(z-zz)**2<radius**2;
  });
}

export function walkStep(x,z,dx,dz,layout){
  const nextX=canOccupy(x+dx,z,layout)?x+dx:x;
  const nextZ=canOccupy(nextX,z+dz,layout)?z+dz:z;
  return [nextX,nextZ];
}

export function nearestWalkable(x,z,layout){
  if(canOccupy(x,z,layout)) return [x,z];
  for(let r=.12;r<2;r+=.12){
    for(let i=0;i<24;i++){
      const angle=i*Math.PI/12;
      const xx=x+r*Math.cos(angle),zz=z+r*Math.sin(angle);
      if(canOccupy(xx,zz,layout)) return [xx,zz];
    }
  }
  return layout.start;
}