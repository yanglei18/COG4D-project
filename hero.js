import * as T from './assets/vendor/three.module.min.js';

const orb = document.getElementById('orb');
const canvas = document.getElementById('ball');
const toggle = document.getElementById('rotate-toggle');
const buttons = [...document.querySelectorAll('[data-mode]')];
const preference = matchMedia('(prefers-reduced-motion: reduce)');
function fallback() {
  orb.querySelector('img').hidden = false;
  canvas.hidden = true;
  canvas.style.display = 'none';
  orb.querySelector('.rotate').style.display = 'none';
  toggle.parentElement.style.display = 'none';
}

async function init() {
  const gl = new T.WebGLRenderer({canvas, antialias:true, alpha:true, powerPreference:'low-power'});
  const response = await fetch('assets/hero/ball.bin');
  if (!response.ok) throw Error('Mesh unavailable');
  const buffer = await response.arrayBuffer();
  const [n,m] = new Uint32Array(buffer,0,2);
  if (buffer.byteLength !== 8+15*n+12*m) throw Error('Incomplete mesh');
  const meshGeo = new T.BufferGeometry();
  meshGeo.setAttribute('position',new T.BufferAttribute(new Float32Array(buffer,8,3*n),3));
  meshGeo.setAttribute('rgb',new T.BufferAttribute(new Uint8Array(buffer,8+12*n+12*m),3,true));
  meshGeo.setIndex(new T.BufferAttribute(new Uint32Array(buffer,8+12*n,3*m),1));
  const pointGeo = new T.BufferGeometry();
  pointGeo.setAttribute('position',meshGeo.getAttribute('position'));
  pointGeo.setAttribute('rgb',meshGeo.getAttribute('rgb'));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-2,2,2,-2,.1,16);
  camera.position.z=6;
  const group = new T.Group();
  group.rotation.order='YXZ';
  group.rotation.x=-.16;
  group.rotation.y=-.32;
  scene.add(group);
  const u={cut:{value:.02}, clock:{value:0}, pixel:{value:1}};
  const common = [
    'attribute vec3 rgb;',
    'uniform float cut, clock, pixel;',
    'varying vec3 vColor;',
    'varying float edge, weight;',
    'float random(vec3 pos){return fract(sin(dot(pos,vec3(12.9898,78.233,47.11)))*43758.5453);}',
    'void main(){',
    '  vec3 p=(modelViewMatrix*vec4(position,1.)).xyz;',
    '  float noise=random(position);',
    '  float fac=clamp((p.z+6.)*1.22,0.,1.);',
    '  float diff=clamp(dot(normalize(vec3(p.xy,p.z+6.)),normalize(vec3(.19,.59,.74))),0.,1.);',
    '  edge=p.x-.22*p.y-cut;',
    '  vec3 c=pow(max(rgb,vec3(.0)),vec3(.84));',
    '  c=c*vec3(1.21,1.24,1.45)+vec3(.018,.025,.064);',
    '  vColor=c*(.64+diff*.54)+vec3(.16,.27,.32)*pow(1.-fac,2.4);',
    '  weight=noise;'
  ].join('\n');
  const frag = 'varying vec3 vColor; varying float edge,weight;\n';
  const solid=new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,
    vertexShader:common+' gl_Position=projectionMatrix*vec4(p,1.); }',
    fragmentShader:frag+[
      'void main(){',
      ' if(edge < -.012) discard;',
      ' vec3 col=vColor+vec3(.14,.68,.65)*exp(-abs(edge)*35.);',
      ' gl_FragColor=vec4(col,1.);',
      '}'
    ].join('\n')});
  const particles=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:common+[
      'float scatter=1.-smoothstep(-1.06,-.15,edge);',
      'float wind=scatter*pow(noise,11.)*(.42+.24*sin(clock*1.25+noise*94.+position.y*4.));',
      'if(cut<.6) p.xy+=vec2(-wind,(random(position.yzx)-.5)*wind*.98);',
      'vColor=mix(vec3(.14,.86,1.),vec3(.47,.72,1.),random(position.zxy));',
      'vColor=mix(vColor,vec3(.66,1.,.96),smoothstep(-.09,.0,edge));',
      'weight=(.12+.87*fac)*(.26+.74*noise);',
      'gl_Position=projectionMatrix*vec4(p,1.);',
      'gl_PointSize=pixel*(.9+1.45*noise*noise);}'
    ].join('\n'),
    fragmentShader:frag+[
      'void main(){if(edge>.02) discard;',
      'float a=1.-smoothstep(.21,.5,length(gl_PointCoord-.5));',
      'gl_FragColor=vec4(vColor,a*weight*.96);}'
    ].join('\n')});
  group.add(new T.Mesh(meshGeo,solid),new T.Points(pointGeo,particles));
  const rings=[];
  function orbit(r,slope,tilt,opacity,phase) {
    const ring=new T.Group();
    ring.rotation.z=slope;
    ring.rotation.x=tilt;
    const curve=new T.EllipseCurve(0,0,r,r,0,Math.PI*2);
    const geo=new T.BufferGeometry().setFromPoints(curve.getPoints(256));
    ring.add(new T.LineLoop(geo,new T.LineBasicMaterial({transparent:true,opacity,color:0x89d7ff,depthWrite:false})));
    const dot=new T.Mesh(new T.SphereGeometry(.014,12,8),new T.MeshBasicMaterial({color:0x8affef}));
    ring.add(dot);
    scene.add(ring);
    rings.push({dot,phase,r});
  }
  orbit(1.47,.32,1.24,.32,5.66);
  orbit(1.33,-.49,1.18,.20,3.7);
  const stars=new T.BufferGeometry();
  const locations=[];
  for(let i=0;i<520;i++){
    const theta=i*2.39996, r=1.02+Math.pow((i*37%521)/521,1.7)*.92;
    locations.push(r*Math.cos(theta),r*Math.sin(theta)*.91,-1);
  }
  stars.setAttribute('position',new T.Float32BufferAttribute(locations,3));
  const field=new T.Points(stars,new T.PointsMaterial({color:0x6fe3ff,size:1.5,transparent:true,opacity:.38}));
  scene.add(field);
  let target=.02, rotating=!preference.matches, visible=true, drag=null, last=0, raf=0;
  const draw=()=>{
    rings.forEach(({dot,phase,r},i)=>{
      const t=phase+(i?-.17:.22)*u.clock.value;
      dot.position.set(r*Math.cos(t),r*Math.sin(t),0);
    });
    field.rotation.z=.011*u.clock.value;
    gl.render(scene,camera);
  };
  function resize(){
    const w=canvas.clientWidth, h=canvas.clientHeight;
    const scale=Math.min(w/3.7,h/2.58);
    const px=Math.min(devicePixelRatio,1.8);
    gl.setPixelRatio(px); gl.setSize(w,h,false);
    camera.left=-(camera.right=w/2/scale);
    camera.bottom=-(camera.top=h/2/scale);
    camera.updateProjectionMatrix();
    u.pixel.value=px*Math.min(1.38,scale/179);
    field.material.size=1.35;
    draw();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  function tick(ts){
    raf=0;
    if(!visible||document.hidden) return;
    const dt=last?Math.min(.06,(ts-last)/1000):0;
    last=ts;
    if(!drag && rotating) {
      group.rotation.y+=dt*.185;
      u.clock.value+=dt;
    }
    u.cut.value+=Math.sign(target-u.cut.value)*Math.min(Math.abs(target-u.cut.value),dt*2.8);
    draw();
    if((rotating && !drag) || u.cut.value!==target) schedule();
  }
  function schedule(){if(!raf&&visible&&!document.hidden) raf=requestAnimationFrame(tick)}
  function play(value) {
    rotating=value;
    toggle.dataset.playing=String(value);
    toggle.setAttribute('aria-label',value?'Pause rotation':'Start rotation');
    last=0;schedule();
  }
  toggle.onclick=()=>play(!rotating);
  buttons.forEach(b=>b.onclick=()=>{
    target={mesh:-1.5,points:1.5,hybrid:.02}[b.dataset.mode];
    buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
    if(preference.matches)u.cut.value=target;
    schedule();
  });
  canvas.onpointerdown=e=>{drag=e;canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{
    if(!drag || e.pointerId!==drag.pointerId) return;
    group.rotation.y+=(e.clientX-drag.clientX)*.009;
    group.rotation.x+=(e.clientY-drag.clientY)*.009;
    drag=e;schedule();
  };
  canvas.onlostpointercapture=()=>{drag=null;schedule()};
  canvas.onkeydown=e=>{
    if(e.key===' ')play(!rotating);
    else if(e.key==='ArrowLeft')group.rotation.y-=.2;
    else if(e.key==='ArrowRight')group.rotation.y+=.2;
    else if(e.key==='ArrowUp')group.rotation.x-=.2;
    else if(e.key==='ArrowDown')group.rotation.x+=.2;
    else return;
    e.preventDefault();schedule();
  };
  preference.onchange=()=>play(!preference.matches);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()}).observe(orb);
  document.addEventListener('visibilitychange',schedule);
  canvas.addEventListener('webglcontextlost',fallback);
  resize();
  orb.querySelector('img').style.display='none';
  play(rotating);
  orb.dataset.ready='true';
}
init().catch(fallback);
