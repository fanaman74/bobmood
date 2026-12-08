import {
  LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  TextureLoader, Vector2, WebGLRenderer
} from 'three';

export type Meadow={setRunning:(playing:boolean)=>void;dispose:()=>void};

const artwork='/assets/meadow-artwork.webp';

const vertexShader=`
 varying vec2 frameUV;
 void main(){
  frameUV=uv;
  gl_Position=vec4(position.xy,0.0,1.0);
 }
`;

const fragmentShader=`
 varying vec2 frameUV;
 uniform sampler2D uArtwork;
 uniform vec2 uCrop;
 uniform vec2 uOffset;
 uniform float uTime;

 vec3 photo(vec2 p){
  return texture2D(uArtwork,vec2(clamp(p.x,0.0,1.0),1.0-clamp(p.y,0.0,1.0))).rgb;
 }

 // The closer heads move farther than the stalk bases. Each region fades into
 // its neighbors so petals and stems stay connected in the original artwork.
 float stalk(vec2 p,float x,float head,float root,float width,float strength){
  float rise=clamp((root-p.y)/(root-head),0.0,1.0);
  float centerDistance=(p.x-x)/width;
  float mask=exp(-centerDistance*centerDistance)*smoothstep(head-.082,head-.016,p.y);
  float phase=x*23.14+head*13.0;
  float primary=sin(uTime*.98+phase)-sin(phase);
  float breeze=sin(uTime*1.63+phase*.57)-sin(phase*.57);
  return mask*pow(rise,1.55)*strength*(primary*.7+breeze*.3);
 }

 vec2 flowerMotion(vec2 p){
  float wave=stalk(p,.063,.20,.78,.090,.0084);
  wave+=stalk(p,.188,.415,.94,.095,.0068);
  wave+=stalk(p,.104,.590,1.04,.073,.0063);
  wave+=stalk(p,.333,.789,1.16,.119,.0068);
  wave+=stalk(p,.488,.826,1.12,.100,.0067);
  wave+=stalk(p,.615,.848,1.18,.106,.0074);
  wave+=stalk(p,.711,.586,1.00,.067,.0069);
  wave+=stalk(p,.830,.876,1.18,.115,.0080);
  wave+=stalk(p,.926,.566,1.03,.076,.0074);
  wave+=stalk(p,.942,.288,.84,.068,.0070);
  wave+=stalk(p,.758,.198,.72,.034,.0038);
  float field=smoothstep(.52,.73,p.y)*(1.0-smoothstep(.89,1.0,p.y));
  wave+=field*.0027*(sin(p.x*39.0+p.y*8.0+uTime*1.26)-sin(p.x*39.0+p.y*8.0));
  return vec2(wave,abs(wave)*.13);
 }

 // Only translate genuine sky pixels. Sampling along the motion path keeps
 // the foreground outlines intact even when clouds pass behind thin stems.
 float skyPixel(vec3 c){
  float blue=smoothstep(.10,.24,c.b-c.r)*smoothstep(.47,.67,c.b);
  float cream=smoothstep(.57,.74,min(c.r,c.g))*smoothstep(.58,.73,c.b);
  return max(blue,cream);
 }

 void main(){
  vec2 p=vec2(frameUV.x,1.0-frameUV.y)*uCrop+uOffset;
  vec3 meadow=photo(p+flowerMotion(p));
  vec2 drift=vec2(-.021*sin(uTime*.15),.004*sin(uTime*.13));
  if(abs(drift.x)+abs(drift.y)>.00001&&p.y<.56){
   vec3 shifted=photo(p+drift);
   float unobstructed=min(skyPixel(meadow),skyPixel(shifted));
   unobstructed=min(unobstructed,skyPixel(photo(p+drift*.48)));
   unobstructed=min(unobstructed,skyPixel(photo(p-drift*.38)));
   float horizon=1.0-smoothstep(.415,.55,p.y);
   float edge=smoothstep(.004,.045,p.x)*(1.0-smoothstep(.955,.996,p.x));
   float tallStalk=(1.0-smoothstep(.013,.035,abs(p.x-(.707+.20*p.y))))*smoothstep(.08,.14,p.y);
   meadow=mix(meadow,shifted,unobstructed*horizon*edge*(1.0-tallStalk));
  }
  gl_FragColor=vec4(meadow,1.0);
 }
`;

export function createMeadow(target:HTMLElement,onReady:(ready:boolean)=>void):Meadow{
 const renderer=new WebGLRenderer({antialias:false,alpha:false,powerPreference:'low-power'});
 const canvas=renderer.domElement;
 canvas.setAttribute('aria-hidden','true');
 const scene=new Scene();
 const camera=new OrthographicCamera(-1,1,1,-1,0,1);
 const geometry=new PlaneGeometry(2,2);
 const uniforms={uArtwork:{value:null as ReturnType<TextureLoader['load']>|null},uCrop:{value:new Vector2(1,1)},uOffset:{value:new Vector2()},uTime:{value:0}};
 const material=new ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false});
 scene.add(new Mesh(geometry,material));
 let running=false,lastTime=0,lost=false,disposed=false,loaded=false;

 function draw(){
  if(loaded&&!lost&&!disposed)renderer.render(scene,camera);
 }
 function resize(){
  const width=target.clientWidth,height=target.clientHeight;
  const image=uniforms.uArtwork.value?.image;
  if(!width||!height||!loaded||!image)return;
  const ratio=width/height,aspect=image.width/image.height;
  const crop=uniforms.uCrop.value;
  crop.set(Math.min(1,ratio/aspect),Math.min(1,aspect/ratio));
  uniforms.uOffset.value.set((1-crop.x)*(width<=700?.23:.5),(1-crop.y)*.5);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,width<=700?1.35:1.55));
  renderer.setSize(width,height,false);
  draw();
 }
 function tick(now:number){
  if(lastTime)uniforms.uTime.value+=Math.min(.1,(now-lastTime)/1000);
  lastTime=now;
  draw();
 }
 function setRunning(next:boolean){
  running=next;
  lastTime=0;
  renderer.setAnimationLoop(next&&loaded&&!lost&&!disposed?tick:null);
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
  if(loaded)onReady(true);
 };
 canvas.addEventListener('webglcontextlost',onLoss);
 canvas.addEventListener('webglcontextrestored',onRestore);
 const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(resize);
 observer?.observe(target);
 window.addEventListener('resize',resize);
 const texture=new TextureLoader().load(artwork,asset=>{
  if(disposed){asset.dispose();return;}
  asset.generateMipmaps=false;
  asset.minFilter=LinearFilter;
  uniforms.uArtwork.value=asset;
  loaded=true;
  target.appendChild(canvas);
  resize();
  setRunning(running);
  if(!lost)onReady(true);
 },undefined,()=>{if(!disposed)onReady(false);});

 return {
  setRunning,
  dispose(){
   disposed=true;
   renderer.setAnimationLoop(null);
   observer?.disconnect();
   window.removeEventListener('resize',resize);
   canvas.removeEventListener('webglcontextlost',onLoss);
   canvas.removeEventListener('webglcontextrestored',onRestore);
   canvas.remove();
   texture.dispose();
   material.dispose();
   geometry.dispose();
   renderer.dispose();
  }
 };
}
