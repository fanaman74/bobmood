import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export type Meadow={setRunning:(playing:boolean)=>void;dispose:()=>void};
const fogColor=0xd4ddc0;

function seededRandom(seed:number){
 return ()=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
 };
}

function groundHeight(x:number,z:number){
 const rolls=.46*Math.sin(x*.115+z*.088)+.24*Math.cos(x*.238-z*.125)+.2*Math.sin(z*.25);
 const farBank=1.65*Math.exp(-(((z+49)/16)**2))*(.72+.38*Math.sin(x*.105+.7));
 const horizon=3.4*Math.exp(-(((z+85)/26)**2))*(.58+.42*Math.cos(x*.077+1.15));
 return -.37+rolls+farBank+horizon;
}

function terrain(){
 const geometry=new THREE.PlaneGeometry(190,164,108,102);
 geometry.rotateX(-Math.PI/2);
 geometry.translate(0,0,-59);
 const positions=geometry.attributes.position;
 const colors=[];
 const light=new THREE.Color(0x668751),dark=new THREE.Color(0x335e41),gold=new THREE.Color(0x7d8f52);
 const color=new THREE.Color();
 for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),z=positions.getZ(i);
  positions.setY(i,groundHeight(x,z));
  const variation=.49+.24*Math.sin(x*.34+z*.41)+.14*Math.sin(x*.81-z*.58);
  color.copy(dark).lerp(light,variation).lerp(gold,Math.max(0,Math.sin(z*.4+x*.15))*.16);
  colors.push(color.r,color.g,color.b);
 }
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.computeVertexNormals();
 return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
}

function sky(time:THREE.IUniform<number>){
 const geometry=new THREE.SphereGeometry(160,28,16);
 const material=new THREE.ShaderMaterial({
  uniforms:{uTime:time,zenith:{value:new THREE.Color(0x5c99bc)},horizon:{value:new THREE.Color(fogColor)},cloudLight:{value:new THREE.Color(0xfff0d7)},cloudShade:{value:new THREE.Color(0xa6bac2)},sunlight:{value:new THREE.Color(0xffdca1)}},
  side:THREE.BackSide,
  depthWrite:false,
  vertexShader:`
   varying vec3 skyRay;
   void main(){
    skyRay=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
   }
  `,
  fragmentShader:`
   varying vec3 skyRay;
   uniform float uTime;
   uniform vec3 zenith;
   uniform vec3 horizon;
   uniform vec3 cloudLight;
   uniform vec3 cloudShade;
   uniform vec3 sunlight;
   float randomAt(vec2 xy){return fract(sin(dot(xy,vec2(127.1,311.7)))*43758.5453);}
   float valueNoise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(randomAt(i),randomAt(i+vec2(1.,0.)),u.x),mix(randomAt(i+vec2(0.,1.)),randomAt(i+vec2(1.)),u.x),u.y);
   }
   float fbm(vec2 p){
    float s=0.,a=.53;
    mat2 shift=mat2(1.54,1.24,-1.24,1.54);
    for(int i=0;i<5;i++){s+=a*valueNoise(p);p=shift*p+vec2(12.,7.);a*=.47;}
    return s;
   }
   void main(){
    vec3 ray=normalize(skyRay);
    float elevation=max(0.,ray.y);
    vec3 sunDirection=normalize(vec3(.48,.255,-.86));
    float glow=max(dot(ray,sunDirection),0.);
    vec3 color=mix(horizon,zenith,smoothstep(0.,.43,elevation));
    color=mix(color,sunlight,pow(glow,15.)*.48);
    color+=sunlight*pow(glow,75.)*.21;
    vec2 clouds=ray.xz/(elevation+.24)*vec2(1.55,1.95)+vec2(12.4+uTime*.031,6.1+uTime*.004);
    float pattern=fbm(clouds+vec2(fbm(clouds*.61),fbm(clouds*.66+9.))*.82);
    float cover=smoothstep(.44,.62,pattern)*smoothstep(.006,.095,elevation);
    float shade=fbm(clouds+vec2(-.18,.24))-pattern;
    vec3 cloud=mix(cloudShade,cloudLight,smoothstep(-.05,.14,shade)+.12*glow);
    color=mix(color,cloud,cover*.88);
    float sun=smoothstep(.99944,.99972,glow);
    color=mix(color,vec3(1.,.86,.55),sun*(1.-cover*.82));
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }
  `
 });
 const mesh=new THREE.Mesh(geometry,material);
 mesh.frustumCulled=false;
 mesh.renderOrder=-2;
 return mesh;
}

function windMaterial(time:THREE.IUniform<number>,strength:number){
 const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89,side:THREE.DoubleSide});
 material.onBeforeCompile=shader=>{
  shader.uniforms.uMeadowTime=time;
  shader.vertexShader='uniform float uMeadowTime;\n'+shader.vertexShader.replace(
   '#include <begin_vertex>',
   `#include <begin_vertex>
   vec3 anchor=instanceMatrix[3].xyz;
   float air=sin(uMeadowTime*1.32+anchor.z*.28+anchor.x*.31);
   float gust=sin(uMeadowTime*.71+anchor.z*.24-anchor.x*.15)*.64;
   float bend=pow(max(position.y,0.),1.7)*${strength.toFixed(3)};
   transformed.x+=(air+gust+.36)*bend;
   transformed.z+=(sin(uMeadowTime*.94+anchor.x*.42)+.45)*bend*.33;`
  );
 };
 material.customProgramCacheKey=()=>`meadow-wind-${strength}`;
 return material;
}

function grassGeometry(){
 const geometry=new THREE.BufferGeometry();
 const positions=[],colors=[],indices=[];
 const root=new THREE.Color(0x4b6740),tip=new THREE.Color(0xc0c787),shade=new THREE.Color();
 for(let row=0;row<5;row++){
  const y=row/4;
  const halfWidth=.084*(1-y)**.76+.002;
  const lean=y*y*.13;
  positions.push(lean-halfWidth,y,0,lean+halfWidth,y,0);
  shade.copy(root).lerp(tip,y*.76);
  colors.push(shade.r,shade.g,shade.b,shade.r,shade.g,shade.b);
  if(row>0){
   const i=(row-1)*2;
   indices.push(i,i+1,i+2,i+1,i+3,i+2);
  }
 }
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.setIndex(indices);
 geometry.computeVertexNormals();
 return geometry;
}

function grass(time:THREE.IUniform<number>,mobile:boolean){
 const rng=seededRandom(90941);
 const count=mobile?12800:23500;
 const grass=new THREE.InstancedMesh(grassGeometry(),windMaterial(time,.34),count);
 const blade=new THREE.Object3D();
 const color=new THREE.Color();
 const palette=[0x83a36a,0xacc17c,0x94aa71,0xd1c77d,0x659168,0xaac18e];
 for(let i=0;i<count;i++){
  const z=11-89*Math.pow(rng(),1.72);
  const reach=11+Math.max(0,11-z)*.64;
  const x=(rng()-.5)*reach*2+.8;
  const scale=(.26+.64*rng())*(.73+.27*Math.sin(x*.18+z*.3)**2);
  blade.position.set(x,groundHeight(x,z)-.028,z);
  blade.rotation.set((rng()-.5)*.49,rng()*Math.PI*2,(rng()-.5)*.42);
  blade.scale.set(.32+rng()*.52,scale,.65);
  blade.updateMatrix();
  grass.setMatrixAt(i,blade.matrix);
  grass.setColorAt(i,color.setHex(palette[Math.floor(rng()*palette.length)]));
 }
 grass.computeBoundingSphere();
 return grass;
}

const variants=[
 {petals:8,tint:0xfff4db,heart:0xe9a530,radius:.116,spike:false},
 {petals:6,tint:0xf0af6c,heart:0x9b593c,radius:.113,spike:false},
 {petals:6,tint:0xfa8d8e,heart:0x785052,radius:.107,spike:false},
 {petals:0,tint:0xa99ad8,heart:0xe7bdd9,radius:.07,spike:true}
] as const;

function colored(part:THREE.BufferGeometry,hex:number){
 const color=new THREE.Color(hex);
 const values=new Float32Array(part.attributes.position.count*3);
 for(let i=0;i<values.length;i+=3){values[i]=color.r;values[i+1]=color.g;values[i+2]=color.b;}
 part.setAttribute('color',new THREE.BufferAttribute(values,3));
 return part;
}

function flowerGeometry(kind:typeof variants[number]){
 const parts:THREE.BufferGeometry[]=[];
 const ellipsoid=(sx:number,sy:number,sz:number,angle:number,x:number,y:number,z:number,color:number)=>{
  const geometry=new THREE.SphereGeometry(1,6,4);
  geometry.scale(sx,sy,sz);
  geometry.rotateY(angle);
  geometry.translate(x,y,z);
  parts.push(colored(geometry,color));
 };
 const stem=new THREE.CylinderGeometry(.013,.025,.94,5,4);
 stem.translate(0,.47,0);
 parts.push(colored(stem,0x577941));
 for(let leaf=0;leaf<3;leaf++){
  const orientation=leaf*2.35+.4;
  const y=.24+leaf*.16;
  const blade=new THREE.SphereGeometry(1,5,3);
  blade.scale(.15-.015*leaf,.019,.042);
  blade.rotateZ(.52+leaf*.1);
  blade.rotateY(orientation);
  blade.translate(Math.cos(orientation)*.097,y,-Math.sin(orientation)*.097);
  parts.push(colored(blade,leaf===1?0x77994c:0x68884a));
 }
 if(kind.spike){
  for(let i=0;i<13;i++){
   const angle=i*2.4;
   const width=.086-i*.0035;
   ellipsoid(width,.046,width*.72,-angle,Math.cos(angle)*width,.72+i*.046,Math.sin(angle)*width,i>8?kind.heart:kind.tint);
  }
 }else{
  for(let i=0;i<kind.petals;i++){
   const angle=i*Math.PI*2/kind.petals;
   const petal=new THREE.SphereGeometry(1,7,5);
   petal.scale(kind.radius,.028,kind.radius*.5);
   petal.rotateZ(.18+.14*Math.sin(i*2));
   petal.translate(kind.radius*1.04,.94+.015*Math.cos(i*3),0);
   petal.rotateY(angle);
   parts.push(colored(petal,kind.tint));
  }
  ellipsoid(.088,.046,.088,0,0,.953,0,kind.heart);
  ellipsoid(.084,.04,.084,0,0,.908,0,0x60874f);
 }
 const geometry=mergeGeometries(parts);
 parts.forEach(part=>part.dispose());
 return geometry;
}

function flowers(time:THREE.IUniform<number>,mobile:boolean){
 const rng=seededRandom(41983);
 const plant=new THREE.Object3D();
 const material=windMaterial(time,.155);
 const tint=new THREE.Color();
 return variants.map((variant,index)=>{
  const clusters=[[3.4,4.6],[5.3,-1],[-3.9,1.4],[.9,-4.5],[7.6,-7.7],[-8,-5.7],[-.7,-10.6],[.6,6.4],[-3.2,-4.5],[10.6,-16.2]];
  const count=(mobile?154:245)+(index===0?94:0);
  const flowers=new THREE.InstancedMesh(flowerGeometry(variant),material,count);
  for(let i=0;i<count;i++){
   const near=i<count*.71;
   const cluster=clusters[(i+index*2)%clusters.length];
   const z=near?cluster[1]+(rng()-.5)*5.7:8-63*rng();
   const x=near?cluster[0]+(rng()-.5)*5.1:(rng()-.45)*(18+Math.max(0,-z)*.83);
   const size=.49+rng()*.73;
   plant.position.set(x,groundHeight(x,z)-.012,z);
   plant.rotation.set((rng()-.5)*.35,rng()*Math.PI*2,(rng()-.5)*.45);
   plant.scale.setScalar(size);
   plant.updateMatrix();
   flowers.setMatrixAt(i,plant.matrix);
   tint.setRGB(.82+rng()*.17,.83+rng()*.17,.84+rng()*.16);
   flowers.setColorAt(i,tint);
  }
  flowers.computeBoundingSphere();
  return flowers;
 });
}

export function createMeadow(target:HTMLElement,onReady:(ready:boolean)=>void):Meadow{
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
 renderer.domElement.setAttribute('aria-hidden','true');
 renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.toneMappingExposure=1.07;
 const mobile=target.clientWidth<720;
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,mobile?1.24:1.55));
 const scene=new THREE.Scene();
 scene.fog=new THREE.FogExp2(fogColor,.019);
 scene.background=new THREE.Color(fogColor);
 const camera=new THREE.PerspectiveCamera(51,1,.09,186);
 const time={value:0};
 const skyMesh=sky(time);
 const ambient=new THREE.HemisphereLight(0xfff6df,0x58674b,2.4);
 const sun=new THREE.DirectionalLight(0xffe6bb,2.6);
 sun.position.set(12,10,-16);
 scene.add(skyMesh,terrain(),grass(time,mobile),...flowers(time,mobile),ambient,sun);
 const copyTarget=new THREE.Vector3();
 let running=false,lastTime=0,lost=false,disposed=false;
 function draw(){
  if(lost||disposed)return;
  skyMesh.position.copy(camera.position);
  renderer.render(scene,camera);
 }
 function resize(){
  const width=target.clientWidth,height=target.clientHeight;
  if(!width||!height)return;
  camera.aspect=width/height;
  camera.fov=width<720?57:47;
  camera.position.set(width<720?.38:-.15,2.05,9.3);
  copyTarget.set(width<720?.6:1.9,1.76,-24);
  camera.lookAt(copyTarget);
  camera.updateProjectionMatrix();
  renderer.setSize(width,height,false);
  draw();
 }
 function tick(now:number){
  if(lastTime)time.value+=Math.min(.1,(now-lastTime)/1000);
  lastTime=now;
  draw();
 }
 function setRunning(next:boolean){
  running=next;
  lastTime=0;
  renderer.setAnimationLoop(next&&!lost&&!disposed?tick:null);
 }
 const onLoss=(event:Event)=>{
  event.preventDefault();
  lost=true;
  renderer.setAnimationLoop(null);
  onReady(false);
 };
 const onRestore=()=>{
  lost=false;
  resize();
  setRunning(running);
  onReady(true);
 };
 renderer.domElement.addEventListener('webglcontextlost',onLoss);
 renderer.domElement.addEventListener('webglcontextrestored',onRestore);
 target.appendChild(renderer.domElement);
 const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(resize);
 observer?.observe(target);
 window.addEventListener('resize',resize);
 resize();
 onReady(true);
 return {
  setRunning,
  dispose(){
   disposed=true;
   renderer.setAnimationLoop(null);
   observer?.disconnect();
   window.removeEventListener('resize',resize);
   renderer.domElement.removeEventListener('webglcontextlost',onLoss);
   renderer.domElement.removeEventListener('webglcontextrestored',onRestore);
   renderer.domElement.remove();
   const materials=new Set<THREE.Material>();
   scene.traverse(object=>{
    if(object instanceof THREE.Mesh){
     object.geometry.dispose();
     if(!Array.isArray(object.material))materials.add(object.material);
     if(object instanceof THREE.InstancedMesh)object.dispose();
    }
   });
   materials.forEach(material=>material.dispose());
   renderer.dispose();
  }
 };
}
