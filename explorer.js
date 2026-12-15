(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const stage = el('stage'), canvas = el('cloud'), status = el('status');
  const sequence = el('sequence'), layer = el('layer'), time = el('time'), motion = el('motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const spin = el('spin'), environment = el('environment'), back = el('back-to-clip');
  const compare=el('compare-layers'), split=el('split'), divider=el('divider');
  const share=divider.querySelector('input');
  let comparing=false;
  const presets = [...el('viewer').querySelectorAll('[data-view]')];
  const clips = new Map([...document.querySelectorAll('[data-scene][data-fps]')]
    .filter(button => button.dataset.scene).map(button => [button.dataset.scene,button.dataset]));
  const params = new URLSearchParams(location.search);
  const linked = location.hash==='#explorer' && clips.has(params.get('scene'));
  if (linked) sequence.value=params.get('scene');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }
  function unavailable(text) {
    message(text);
    stage.parentElement.querySelectorAll('button,select,input').forEach(b=>b.disabled=true);
    back.hidden=true;
    window.addEventListener('open-scene',()=>stage.scrollIntoView({block:'center'}));
  }
  if (!gl) return unavailable('Enable WebGL to explore the 3D scene.');

  // Observations are a merged sample without instance IDs. Only the two
  // completed layers can be isolated; Compare always shows the full scene.
  const instances = document.createElement('div');
  instances.className = 'instance-bar';
  instances.innerHTML = `
    <span class="instance-title">Focus</span>
    <div class="instance-list" role="group" aria-label="Isolate a completed object"></div>
    <span class="instance-shared" hidden>All observed objects</span>
    <span class="path-key" hidden>Center paths <i></i> Past <i></i> Future</span>
    <button id="paths" type="button" aria-pressed="false" title="Fitted object centers · Solid past, dashed future">
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="4" cy="17" r="2.6"/><path d="M6 15Q13 3 18 8"/><circle cx="20" cy="9" r="2.6"/></svg>
      Paths
    </button>`;
  stage.before(instances);
  const list = instances.querySelector('.instance-list');
  const shared = instances.querySelector('.instance-shared');
  const key = instances.querySelector('.path-key');
  const paths = el('paths'), overlay = document.createElement('canvas');
  overlay.className = 'center-paths';
  overlay.hidden = true;
  overlay.setAttribute('aria-hidden','true');
  canvas.after(overlay);
  const ink = overlay.getContext('2d');
  const labels = {
    crossing:['SUV','Sedan'], boulevard:['Bus','SUV','Gray','Dark','White'], junction:['Dark car','Silver car'],
    shelf:['Lotion','Toothpaste','Jar','Perfume','Pump','Cream'], paddle:['Case','Paddle'], shuttle:['Shuttlecock','Tube'],
    courtside:['Basketball','Pump','Football'],
    plush:['Basket','Right toy','Left toy'], spin:['Ball','Can','Box'],
    push:{0:'Book',1:'Ball',3:'Mug',4:'Box'}, sort:['Button','Basketball','Bin','Football','Tray'],
    unbox:['Lid','Box','Cube'], bricks:{0:'Board',1:'Pink',2:'White',4:'Purple',5:'Yellow',6:'Blue'}, align:['Left','Right','Middle'],
    turntable:{0:'Ball',2:'Box'}, box:['Box'], occlusion:{1:'Box'}, rail:['Ball']
  };
  const accents = ['#5ef5d6','#ffb579','#c8acff','#79caff','#ffda52','#ff86b8'];
  const brickColors = {green:'#5ef5d6',pink:'#ff86b8',white:'#ffffff',purple:'#b9a0ff',yellow:'#ffda52',blue:'#69baff'};
  let focusId = null, tracing = linked && params.get('paths')==='1';
  function merged() { return comparing || layer.value==='observed'; }
  function included(obj) { return merged() || focusId===null || obj.id===focusId; }
  function refreshInstances() {
    const mixed = merged() && scene?.objects.length>1;
    shared.hidden = !mixed;
    list.hidden = Boolean(mixed);
    instances.querySelector('.instance-title').hidden = mixed || scene?.objects.length===1;
    for (const button of list.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.target===String(focusId)));
    }
    paths.setAttribute('aria-pressed',String(tracing));
    key.hidden = !tracing;
  }
  function populateInstances() {
    list.replaceChildren();
    const multi = scene.objects.length>1;
    for (const obj of multi ? [null,...scene.objects] : scene.objects) {
      const item = document.createElement(multi ? 'button' : 'span');
      item.textContent = obj ? labels[scene.name][obj.id] : 'All';
      if (obj) {
        item.className = 'track-label';
        item.style.setProperty('--track-color',obj.accent);
      }
      if (multi) {
        const id = obj?.id ?? null;
        item.type = 'button';
        item.dataset.target = String(id);
        item.onclick = () => {
          focusId = id===focusId ? null : id;
          refreshInstances();
          draw();
        };
      }
      list.append(item);
    }
    refreshInstances();
  }
  paths.onclick = () => {
    tracing = !tracing;
    refreshInstances();
    reframe();
    draw();
  };

  // All three layers share an orthographic camera in first-frame coordinates.
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  let pointsBuffer, meshBuffer, indices, uniforms, position, color, normal;
  function setup() {
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, `
      attribute vec3 p, rgb, normal;
      uniform mat4 model;
      uniform mat3 view;
      uniform vec3 origin, scale;
      uniform float size;
      uniform mediump float environment;
      uniform bool surface;
      varying lowp vec4 tint;
      void main() {
        vec3 q = view * (model * vec4(p, 1.)).xyz - origin;
        gl_Position = vec4(q * scale, 1.);
        gl_PointSize = size;
        if (surface) {
          vec3 n = view * (model * vec4(normal, 0.)).xyz;
          n /= max(length(n), .00001);
          float light = abs(dot(n, normalize(vec3(-.38, .56, .76))));
          float rim = pow(1. - min(abs(n.z), 1.), 3.);
          vec3 diffuse = mix(vec3(.76,.81,.89), vec3(1.17,1.15,1.12), light);
          tint = vec4(min(rgb * diffuse + vec3(.043,.057,.073) * rim, 1.), 1.);
          return;
        }
        float luma = dot(rgb, vec3(.299, .587, .114));
        if (environment > .5) {
          float depth = q.z * -scale.z;
          float near = smoothstep(-1., .26, depth);
          float fade = 1. - smoothstep(.2, .96, depth);
          // Match the muted scene colors in the paired videos.
          vec3 context = rgb * .33 + vec3(.25,.33,.39) * luma + vec3(.055,.114,.18);
          vec3 backdrop = mix(vec3(.06,.10,.16), context, .55 + .45 * near);
          float edge = 1. - .62 * smoothstep(.68, 1.3, length(gl_Position.xy));
          tint = vec4(backdrop, (.22 + .30 * near) * fade * edge);
          return;
        }
        vec3 vivid = pow(max(mix(vec3(luma), rgb, 1.24), vec3(0.)), vec3(.78));
        vivid *= 1.12 + clamp(q.z * -scale.z, -.12, .12);
        tint = vec4(min(vivid, 1.), 1.);
      }
    `));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying lowp vec4 tint;
      uniform bool surface;
      uniform mediump float environment;
      void main() {
        if (surface) {
          gl_FragColor = tint;
          return;
        }
        float d = length(gl_PointCoord - vec2(.5));
        if (d > .5) discard;
        float weight = environment > .5 ? exp(-16. * d * d) : 1. - smoothstep(.29, .5, d);
        gl_FragColor = vec4(tint.rgb, tint.a * weight);
      }
    `));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    uniforms = {};
    for (const name of ['model','view','origin','scale','size','environment','surface']) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    position = gl.getAttribLocation(program, 'p');
    color = gl.getAttribLocation(program, 'rgb');
    normal = gl.getAttribLocation(program, 'normal');
    gl.enableVertexAttribArray(position);
    gl.enableVertexAttribArray(color);
    pointsBuffer = gl.createBuffer();
    meshBuffer = gl.createBuffer();
    indices = gl.createBuffer();
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
  }
  function upload() {
    if (!scene || gl.isContextLost()) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, pointsBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, scene.bytes, gl.STATIC_DRAW);
    if (scene.meshBytes) uploadMesh();
  }
  function uploadMesh() {
    if (gl.isContextLost()) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, scene.meshBytes, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.meshBytes.byteLength, gl.STATIC_DRAW);
    for (const {mesh} of scene.objects) {
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, mesh.indexOffset,
        new Uint16Array(scene.meshBytes, mesh.indexOffset, mesh.indexCount));
    }
  }

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const defaults = {
    crossing:[-.38,.24], boulevard:[-.25,.30], junction:[-.18,.28],
    shelf: [-.1,-.05], courtside:[.05,.04], paddle: [.18,.08], shuttle: [-.20,-.08], occlusion: [.25,.15],
    push:[.05,.03], sort:[.04,.04], unbox:[.04,.04], bricks:[-.03,.02], align:[.04,.04],
    plush: [-.08,.06], spin: [.1,.1], turntable: [.122,.133], box: [.42,.24], rail: [.237,-.123]
  };
  let scene, request, index = 0, yaw, pitch, zoom, view, bounds;
  let visible = false, playing = !reduced.matches, orbit = false, backdrop = true;
  let raf = 0, last = 0, lastOrbit = 0;
  const pointers = new Map();
  function prepare(meta, bytes, name) {
    // Poses are row-major 3x4 matrices with the track scale already applied.
    const samples = meta.frames.map(() => []);
    for (const [number,obj] of meta.objects.entries()) {
      const xyz = new Float32Array(bytes, obj.offset, obj.count * 3);
      obj.accent = name==='bricks' ? brickColors[obj.token] || accents[number] : accents[number];
      // Fixed centroid of the area-sampled canonical surface, transformed
      // by exactly the same scale and pose as its mesh in each frame.
      const center = [0,0,0];
      for (let k=0;k<xyz.length;k++) center[k%3] += xyz[k]/obj.count;
      obj.centers = obj.poses.map(m=>m && [0,4,8].map(j=>
        m[j]*center[0] + m[j+1]*center[1] + m[j+2]*center[2] + m[j+3]));
      obj.poses = obj.poses.map((m, i) => {
        if (!m) return null;
        for (let k = 0; k < Math.min(360, obj.count) * 3; k += 3) {
          for (let j = 0; j < 12; j += 4) {
            samples[i].push(m[j]*xyz[k]+m[j+1]*xyz[k+1]+m[j+2]*xyz[k+2]+m[j+3]);
          }
        }
        return [m[0],m[4],m[8],0, m[1],m[5],m[9],0, m[2],m[6],m[10],0,
                m[3],m[7],m[11],1];
      });
    }
    return { ...meta, samples, bytes };
  }

  function reframe() {
    if (!scene) return;
    const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch);
    view = [a,b*d,-b*c, 0,c,d, b,-a*d,a*c];
    const boxes = scene.samples.map(points => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      if (!points.length) points = scene.center;
      for (let k = 0; k < points.length; k += 3) {
        for (let j = 0; j < 3; j++) {
          const q = view[j]*points[k]+view[j+3]*points[k+1]+view[j+6]*points[k+2];
          lo[j] = Math.min(lo[j], q);
          hi[j] = Math.max(hi[j], q);
        }
      }
      return { lo, hi };
    });
    // Smooth only the camera, keeping all estimated transforms and gaps intact.
    const aspect = canvas.width / canvas.height;
    if (tracing || scene.name==='push') {
      // Keep the tabletop fixed while the ball rolls across the frame.
      // Paths also need one shared view of the full trajectory.
      const lo = [0,1,2].map(j=>Math.min(...boxes.map(box=>box.lo[j])));
      const hi = [0,1,2].map(j=>Math.max(...boxes.map(box=>box.hi[j])));
      const origin = lo.map((v,j)=>(v+hi[j])/2);
      const half = Math.max((hi[0]-lo[0])/aspect,hi[1]-lo[1],scene.radius*.7)*.585;
      bounds = boxes.map(()=>({origin,half}));
      return;
    }
    bounds = boxes.map((box, i) => {
      const origin = [0,0,0];
      let total = 0;
      for (let k = -20; k <= 20; k++) {
        const {lo,hi} = boxes[clamp(i+k,0,boxes.length-1)];
        const w = 21-Math.abs(k);
        for (let j = 0; j < 3; j++) origin[j] += w*(lo[j]+hi[j])/2;
        total += w;
      }
      for (let j = 0; j < 3; j++) origin[j] /= total;
      const extent = j => Math.max(box.hi[j]-origin[j],origin[j]-box.lo[j]);
      return { origin, half: Math.max(extent(0)/aspect,extent(1),scene.radius*.35) };
    });
    const peak = Math.max(...bounds.map(b => b.half));
    for (const box of bounds) box.half = peak * 1.17;
  }

  function drawPaths(origin, scale) {
    overlay.hidden = !tracing;
    if (!tracing) return;
    const {width,height} = overlay;
    const ratio = width/canvas.clientWidth;
    ink.clearRect(0,0,width,height);
    ink.lineJoin = ink.lineCap = 'round';
    for (const obj of scene.objects) {
      if (!included(obj)) continue;
      const path = obj.centers.map(p=>p && [0,1].map(j=>{
        const q = view[j]*p[0]+view[j+3]*p[1]+view[j+6]*p[2]-origin[j];
        return ((j ? height : width) + (j ? -1 : 1)*q*height*scale)/2;
      }));
      function segment(start,end,future) {
        ink.beginPath();
        for (let i=start;i<=end;i++) {
          if (!path[i]) continue;
          if (i===start || !path[i-1] || scene.frames[i]!==scene.frames[i-1]+1) ink.moveTo(...path[i]);
          else ink.lineTo(...path[i]);
        }
        ink.setLineDash(future ? [4*ratio,5*ratio] : []);
        ink.globalAlpha = future ? .9 : 1;
        ink.strokeStyle = '#061624ad';
        ink.lineWidth = 4*ratio;
        ink.stroke();
        ink.strokeStyle = obj.accent;
        ink.lineWidth = 2.3*ratio;
        ink.stroke();
      }
      segment(index,path.length-1,true);
      segment(0,index,false);
      if (path[index]) {
        ink.beginPath();
        ink.arc(...path[index],4.2*ratio,0,Math.PI*2);
        ink.fillStyle = obj.accent;
        ink.fill();
        ink.strokeStyle = '#0c1a29';
        ink.stroke();
      }
    }
  }

  function draw() {
    if (!scene || !visible || document.hidden || gl.isContextLost() || !bounds) return;
    const {width, height} = canvas;
    const {origin, half} = bounds[index];
    const scale = zoom / half;
    const unit = height * scale * scene.radius;
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(uniforms.view, false, view);
    gl.uniform3fv(uniforms.origin, origin);
    gl.uniform3f(uniforms.scale, scale*height/width, scale, -.35/scene.radius);
    gl.bindBuffer(gl.ARRAY_BUFFER, pointsBuffer);
    gl.disableVertexAttribArray(normal);
    gl.uniform1i(uniforms.surface, 0);
    function points(cloud, model, diameter, background = false) {
      if (!model || !cloud.count) return;
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, cloud.offset);
      gl.vertexAttribPointer(color, 3, gl.UNSIGNED_BYTE, true, 0, cloud.offset+12*cloud.count);
      gl.uniformMatrix4fv(uniforms.model, false, model);
      gl.uniform1f(uniforms.size, clamp(diameter, 1.35, 28));
      gl.uniform1f(uniforms.environment, background ? 1 : 0);
      gl.drawArrays(gl.POINTS, 0, cloud.count);
    }
    if (backdrop) {
      gl.depthMask(false);
      points(scene.background, identity, unit*scene.splat, true);
      gl.depthMask(true);
    }
    // Partition a single render at the same camera, scale and timestamp.
    if (comparing) {
      const x=Math.round(width*share.valueAsNumber/100);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0,0,x,height);
      points(scene.observed[index], identity, unit*.011);
      gl.scissor(x,0,width-x,height);
    }
    if (!comparing && layer.value === 'observed') points(scene.observed[index], identity, unit*.011);
    else if ((comparing || layer.value === 'mesh') && scene.meshBytes) {
      gl.uniform1i(uniforms.surface, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.enableVertexAttribArray(normal);
      for (const obj of scene.objects) {
        const {mesh, poses} = obj;
        if (!included(obj) || !poses[index]) continue;
        gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, mesh.offset);
        gl.vertexAttribPointer(color, 3, gl.UNSIGNED_BYTE, true, 0, mesh.colorOffset);
        gl.vertexAttribPointer(normal, 3, gl.BYTE, true, 0, mesh.normalOffset);
        gl.uniformMatrix4fv(uniforms.model, false, poses[index]);
        gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, mesh.indexOffset);
      }
    } else for (const obj of scene.objects) {
      if (included(obj)) points(obj, obj.poses[index], unit*.0055);
    }
    if (comparing) gl.disable(gl.SCISSOR_TEST);
    drawPaths(origin,scale);
    const note = el('points-note');
    const n=scene.observed[index].count;
    note.hidden=!(comparing || layer.value==='observed') || n>=120;
    if (!note.hidden) note.textContent=n===0 ? 'No valid foreground points in this frame'
      : n+' observed '+(n===1?'point':'points')+' in this frame';
    updateFrame(scene.frames.length);
  }

  function tick(now) {
    if (orbit) {
      yaw += Math.min(now-(lastOrbit || now),80)*.00055;
      lastOrbit = now;
      reframe();
      draw();
    } else {
      if (!last) last = now;
      const step = Math.floor((now-last)*scene.fps/1000);
      if (step) {
        last += step*1000/scene.fps;
        index = (index+step)%scene.frames.length;
        draw();
      }
    }
    raf = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(raf);
    last = lastOrbit = 0;
    motion.dataset.playing = String(playing);
    motion.setAttribute('aria-label', playing ? 'Pause playback' : 'Play sequence');
    spin.setAttribute('aria-pressed',String(orbit));
    if (scene && visible && !document.hidden && !gl.isContextLost()) {
      draw();
      if ((playing || orbit) && !pointers.size) raf = requestAnimationFrame(tick);
    }
  }
  function markPreset(name) {
    for (const button of presets) button.setAttribute('aria-pressed',String(button.dataset.view===name));
  }
  function preset(name) {
    orbit = false;
    // Account for camera tilt relative to the basket rim and the rotating tabletop.
    const top = {crossing:[0,1.52],boulevard:[0,1.22],junction:[0,1.22],plush:[-.05,.54],spin:[-.20,1.05]}[sequence.value] ?? [0,Math.PI/2];
    [yaw,pitch] = {front:defaults[sequence.value],side:[Math.PI/2,0],
      overhead:top,back:[Math.PI,0]}[name];
    zoom = 1;
    markPreset(name);
    reframe();
    sync();
  }
  function reset() { preset('front'); }
  function describe() {
    const name = sequence.value;
    const source = name==='paddle' || name==='shuttle'
      ? 'Masked pointmaps use a lower confidence threshold (0.05) for display.'
      : 'Observed points show only visible surfaces with valid depth.';
    const fit = {
      crossing:'Select the SUV or sedan to follow it from the onboard camera.',
      boulevard:'Choose Top and turn on Paths to see how the four cars move relative to the bus.',
      junction:'Follow both cars as the silver car leaves the camera’s field of view.',
      paddle:'Mask reprojection and optical flow refine the paddle and case poses.',
      shelf:'Select Jar and turn on Paths to follow it between the other five items.',
      courtside:'Select Pump to follow its tip as it approaches the basketball.',
      shuttle:'Mask reprojection and optical flow refine the shuttlecock and tube poses.',
      spin:'We refine ball and can orientations with masks and optical flow. Their rotations are estimates. The box retains its original fit.',
      plush:'Masks, optical flow and depth refine the poses. Left and right refer to the toys at the start.',
      push:'Select the ball and turn on Paths to follow it past the mug. Optical flow refines its rotation.',
      sort:'Select the button to follow it from the dark tray into the pink bin.',
      unbox:'Select the cube to see its path over the side of the box.',
      bricks:'Select White to follow the brick as the gripper turns it above the board.',
      align:'Left, Middle and Right refer to the cubes at the start. We refine orientation using their outlines.',
      turntable:'The ball uses a mask-guided fit. The box retains its original pose estimates.'
    }[name];
    el('scene-info').textContent = fit ? fit+' '+source : source;
  }
  async function read({name,controller},file) {
    const version=clips.get(name).version;
    const response = await fetch('assets/geometry/'+name+'/'+file+(version?'?v='+version:''), {signal:controller.signal});
    if (!response.ok) throw Error(file+' ('+response.status+')');
    return file.endsWith('.json') ? response.json() : response.arrayBuffer();
  }
  async function showLayer() {
    refreshInstances();
    if (!scene) return;
    const current = scene;
    if ((!comparing && layer.value!=='mesh') || current.meshBytes) {
      message('');
      sync();
      return;
    }
    message('Loading mesh…');
    if (current.loading) return;
    current.loading = true;
    try {
      const bytes = await read(request,'mesh.bin');
      if (current!==scene) return;
      current.meshBytes = bytes;
      uploadMesh();
      message('');
    } catch (error) {
      if (current!==scene) return;
      current.meshBytes = null;
      if (layer.value==='mesh' || comparing) {
        setCompare(false);
        layer.value = 'complete';
        message('Mesh unavailable. Showing surface points.');
      }
    } finally {
      current.loading = false;
      if (current===scene) sync();
    }
  }
  function updateFrame(count) {
    time.value = index;
    const pad = n => String(n).padStart(3,'0');
    el('frame').textContent = pad(index+1)+' / '+pad(count);
  }
  async function load(frame=0) {
    request?.controller.abort();
    const pending = request = {name:sequence.value,controller:new AbortController()};
    const clip = clips.get(sequence.value);
    const count = Number(clip.count);
    index = clamp(frame,0,count-1);
    time.max = count-1;
    updateFrame(count);
    orbit = false;
    scene = bounds = null;
    focusId = null;
    list.replaceChildren();
    shared.hidden = overlay.hidden = true;
    pointers.clear();
    canvas.style.cursor = 'grab';
    markPreset('front');
    describe();
    sync();
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    message('Loading scene…');
    el('points-note').hidden = true;
    time.disabled = true;
    try {
      const [meta,bytes] = await Promise.all([read(pending,'meta.json'),read(pending,'points.bin')]);
      if (request !== pending) return;
      if (meta.frames.length!==count) throw Error('Scene and clip lengths differ');
      scene = prepare(meta,bytes,pending.name);
      scene.fps = Number(clip.fps);
      scene.name = pending.name;
      scene.splat = {crossing:.019, boulevard:.015, junction:.015,
        push:.022, sort:.022, unbox:.022, bricks:.022, align:.021,
        shelf:.028, courtside:.023, paddle:.024, shuttle:.025, plush:.023, spin:.023, turntable:.021, box:.015, occlusion:.025, rail:.031}[scene.name];
      populateInstances();
      upload();
      time.disabled = false;
      reset();
      showLayer();
    } catch (error) {
      if (pending.controller.signal.aborted) return;
      console.error(error);
      scene = null;
      message('Unable to load scene. Select another scene or retry.');
    }
  }
  function magnify(factor) {
    zoom = clamp(zoom*factor,.5,5);
    draw();
  }
  function rotate(x,y) {
    orbit = false;
    markPreset('');
    yaw += x;
    pitch = clamp(pitch+y,-Math.PI/2,Math.PI/2);
    reframe();
    sync();
  }
  function seek(i) {
    if (!scene) return;
    index = clamp(i,0,scene.frames.length-1);
    updateFrame(scene.frames.length);
    playing = false;
    sync();
  }
  function toggle() { orbit = false; playing = !playing; sync(); }
  motion.onclick = toggle;
  el('home-view').onclick = reset;
  sequence.onchange = () => load();
  function setCompare(on) {
    comparing=on;
    compare.setAttribute('aria-pressed',String(on));
    split.hidden=!on;
    layer.disabled=on;
    refreshInstances();
  }
  function moveDivider(){
    divider.style.setProperty('--split',share.value+'%');
    share.setAttribute('aria-valuetext',share.value+' percent');
    draw();
  }
  share.oninput=moveDivider;
  compare.onclick=()=>{
    setCompare(!comparing);
    if (comparing) {
      playing=orbit=false;
      share.value=50;
      moveDivider();
      sync();
    }
    showLayer();
  };
  layer.onchange = showLayer;
  time.oninput = () => seek(Number(time.value));
  for (const button of presets) button.onclick = () => preset(button.dataset.view);
  spin.onclick = () => {
    orbit = !orbit;
    playing = false;
    markPreset('');
    sync();
  };
  environment.onclick = () => {
    backdrop = !backdrop;
    environment.setAttribute('aria-pressed',String(backdrop));
    draw();
  };
  window.addEventListener('open-scene',e=>{
    const {scene:name,frame} = e.detail;
    if (!clips.has(name)) return;
    setCompare(false);
    focusId = null;
    playing = orbit = false;
    layer.value = 'mesh';
    sequence.value = name;
    const target = Number.isInteger(frame) ? frame : 0;
    if (scene?.name===name) {
      seek(target);
      reset();
      showLayer();
    } else load(target);
    // Skip intermediate sections rather than loading other videos on the way.
    el('viewer').scrollIntoView({block:'center',behavior:'instant'});
  });
  back.onclick = () => {
    playing = orbit = false;
    sync();
    window.dispatchEvent(new CustomEvent('open-clip',{detail:{scene:sequence.value,frame:index}}));
  };
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label','4D scene. Arrow keys rotate, plus and minus zoom, brackets step frames, Space toggles playback, Home resets the view.');
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';
  canvas.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const actions = {
      ArrowLeft:()=>rotate(-.12,0), ArrowRight:()=>rotate(.12,0),
      ArrowUp:()=>rotate(0,-.12), ArrowDown:()=>rotate(0,.12),
      '+':()=>magnify(1.15), '=':()=>magnify(1.15), '-':()=>magnify(1/1.15),
      '[':()=>seek(index-1), ']':()=>seek(index+1), ' ':toggle, Home:reset
    };
    if (Object.hasOwn(actions,e.key)) { e.preventDefault(); actions[e.key](); }
  };
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    magnify(Math.exp(clamp(-e.deltaY*.0015,-.35,.35)));
  }, {passive:false});
  canvas.onpointerdown = e => {
    if (e.button !== 0) return;
    orbit = false;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
    canvas.style.cursor = 'grabbing';
    sync();
  };
  function distance() {
    const [a,b] = pointers.values();
    return Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
  }
  canvas.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const gap = pointers.size > 1 ? distance() : 0;
    pointers.set(e.pointerId,e);
    if (gap) magnify(distance()/gap);
    else rotate((e.clientX-prev.clientX)*.009,(e.clientY-prev.clientY)*.009);
  };
  canvas.onlostpointercapture = e => {
    pointers.delete(e.pointerId);
    if (!pointers.size) canvas.style.cursor = 'grab';
    sync();
  };
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    sync();
    message('Restoring graphics…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    setup();
    if (scene) {
      upload();
      showLayer();
      sync();
    } else if (visible) load(index);
  });
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change', () => { if (reduced.matches) { playing = orbit = false; sync(); } });
  try { setup(); } catch (error) {
    console.error(error);
    return unavailable('This browser could not start the WebGL viewer.');
  }
  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio,2);
    canvas.width = Math.max(1,Math.round(canvas.clientWidth*ratio));
    canvas.height = Math.max(1,Math.round(canvas.clientHeight*ratio));
    overlay.width = canvas.width;
    overlay.height = canvas.height;
    reframe();
    draw();
  }).observe(stage);
  sync();
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(stage);
  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    preload.disconnect();
    if (!scene && !request) load();
  }, {rootMargin:'650px'});
  preload.observe(stage);
})();
