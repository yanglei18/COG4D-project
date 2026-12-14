(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const all=query=>Array.from(document.querySelectorAll(query));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const pad=n=>String(n).padStart(3,'0');
  const stamp=(i,n)=>pad(i+1)+' / '+pad(n);
  const center=item=>{
    const headerHeight=document.querySelector('header').offsetHeight;
    const rect=item.getBoundingClientRect();
    const margin=Math.max(0,(innerHeight-rect.height-headerHeight)/2);
    window.scrollBy({top:rect.top-headerHeight-margin,behavior:'instant'});
  };
  const frameOf=(video,fps,n)=>Math.min(n-1,Math.floor(video.currentTime*fps+.0001));

  // Visibility changes must never undo a manual pause.
  function preview(video,button,title,update){
    let enabled=!reduced.matches,visible=false,raf;
    function sync(){
      if(enabled && (visible || document.fullscreenElement?.contains(video)) && !document.hidden){
        video.play().catch(error=>{
          if(error.name!=='AbortError') icon();
        });
      }else video.pause();
    }
    function icon(){
      button.dataset.playing=String(!video.paused);
      button.setAttribute('aria-label',(video.paused?'Play ':'Pause ')+title);
      cancelAnimationFrame(raf);
      update();
      if(!video.paused) raf=requestAnimationFrame(function frame(){
        update();
        if(!video.paused) raf=requestAnimationFrame(frame);
      });
    }
    function run(value){enabled=value;sync()}
    button.onclick=video.onclick=()=>run(video.paused);
    video.onplay=video.onpause=icon;
    video.onseeked=video.onloadeddata=update;
    const observer=new IntersectionObserver(([entry])=>{
      visible=entry.intersectionRatio>=.24;
      sync();
    },{threshold:[0,.24]});
    observer.observe(video);
    document.addEventListener('visibilitychange',sync);
    document.addEventListener('fullscreenchange',sync);
    reduced.addEventListener('change',()=>run(!reduced.matches));
    return {run,sync,seek(t){
      if(!video.readyState && video.preload==='none'){
        video.preload='auto';
        video.load();
      }
      video.currentTime=t;
      update();
    }};
  }

  const teaser=el('teaser'), stages=all('[data-seek]');
  const names=['Input video','Visible points','Completed objects','Novel view · Frozen time'];
  let stage=-1;
  function showStage(){
    const index=stages.findLastIndex(b=>teaser.currentTime>=+b.dataset.seek);
    if(index===stage)return;
    stage=index;
    el('teaser-title').textContent=names[index];
    stages.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  }
  const intro=preview(teaser,el('teaser-play'),'preview',showStage);
  if(reduced.matches)intro.seek(141/24);
  fetch('assets/hero/timing.json').then(r=>r.json()).then(frames=>{
    el('teaser-open').hidden=false;
    el('teaser-open').onclick=()=>{
      intro.run(false);
      reel.run(false);
      const frame=frames[frameOf(teaser,24,frames.length)];
      window.dispatchEvent(new CustomEvent('open-scene',{detail:{scene:'shuttle',frame}}));
    };
  }).catch(()=>{el('teaser-open').hidden=true});
  stages.forEach(b=>b.onclick=()=>{
    intro.seek(+b.dataset.seek);
    intro.run(false);
  });
  const showcase=document.querySelector('.showcase');
  el('art-mode').onclick=()=>{
    const rotate=!showcase.hidden;
    showcase.hidden=rotate;
    el('orb').hidden=document.querySelector('.tools').hidden=!rotate;
    el('art-mode').firstChild.textContent=rotate?'Show scene ':'Rotate a 3D object ';
    el('art-detail').textContent=rotate?'Reconstructed ball':'Two objects · Refined poses';
    if(rotate){
      teaser.pause();
      import('./hero.js').catch(()=>el('art-detail').textContent='Reconstructed ball · Still view');
    }
  };

  const clip=el('clip'),bar=el('reel-time'),repeat=el('repeat'),speed=el('speed');
  const choices=all('[data-clip]'), pair=document.querySelector('.pair');
  let current=choices[0], fps=+current.dataset.fps,count=+current.dataset.count;
  function showFrame(){
    const i=frameOf(clip,fps,count);
    if(+bar.value!==i)bar.value=i;
    const label=stamp(i,count);
    if(el('reel-clock').textContent!==label)el('reel-clock').textContent=label;
  }
  const reel=preview(clip,el('clip-toggle'),'comparison',showFrame);
  function seek(i){
    reel.run(false);
    // Seek inside the frame to avoid landing just before an encoded boundary.
    reel.seek((Math.min(count-1,Math.max(0,i))+.1)/fps);
  }
  const spatial=el('spatial'), panel=el('panel');
  let preferSpatial=false, wide=false;
  function swapClip(){
    const path=wide ? 'assets/spatial/'+current.dataset.scene : 'assets/clips/'+current.dataset.clip;
    const version=current.dataset.version||'6';
    clip.poster=path+'.webp?v='+version;
    clip.src=path+'.mp4?v='+version;
    clip.load();
    clip.playbackRate=+speed.value;
  }
  function renderLayout(){
    const layout=panel.value;
    el('demos').dataset.layout=layout;
    el('demos').classList.toggle('spatial',wide);
    spatial.hidden=!current.hasAttribute('data-spatial');
    el('featured').hidden=!!current.dataset.scene;
    spatial.setAttribute('aria-pressed',String(wide));
    el('observed-label').hidden=!(wide && layout==='both');
    el('reel-result').textContent=wide?'Completed mesh':'COG4D reconstruction';
    el('view-note').hidden=!wide;
    clip.setAttribute('aria-label',wide?'Input, observed points and mesh in sync':'Synchronized input and reconstruction');
  }
  function setSpatial(value){
    const i=frameOf(clip,fps,count), running=!clip.paused;
    preferSpatial=wide=value;
    panel.value='both';
    renderLayout();
    swapClip();
    reel.seek((i+.1)/fps);
    reel.run(running);
  }
  spatial.onclick=()=>setSpatial(!wide);
  el('featured').onclick=()=>{
    preferSpatial=true;
    repeat.value='one';
    clip.loop=true;
    panel.value='both';
    select(choices.find(b=>b.dataset.scene==='shuttle'));
    center(pair);
  };
  clip.addEventListener('error',()=>{
    if(wide)setSpatial(false);
  });
  function select(b,frame){
    if(!b)return;
    const changed=current!==b;
    current=b;
    fps=+b.dataset.fps;
    count=+b.dataset.count;
    bar.max=count-1;
    choices.forEach(item=>item.setAttribute('aria-pressed',String(item===b)));
    el('reel-name').textContent=b.querySelector('span').textContent;
    el('reel-source').textContent=b.dataset.fit;
    el('reel-note').textContent=b.dataset.note;
    el('inspect-frame').hidden=!b.dataset.scene;
    el('explore-list').hidden=!!b.dataset.scene;
    wide=preferSpatial && b.hasAttribute('data-spatial');
    renderLayout();
    if(changed)swapClip();
    if(frame!==undefined)seek(frame);
    else {
      if(!changed)reel.seek(0);
      reel.run(true);
    }
    showFrame();
  }
  choices.forEach(b=>b.onclick=()=>{
    repeat.value='one';
    clip.loop=true;
    select(b);
    const rect=pair.getBoundingClientRect();
    if(rect.top<65 || rect.bottom>innerHeight)center(pair);
  });
  const params=new URLSearchParams(location.search);
  const linked=choices.find(b=>b.dataset.clip===params.get('demo'));
  if(linked && location.hash==='#demos'){
    preferSpatial=params.get('view')==='spatial';
    repeat.value='one';
    clip.loop=true;
    select(linked,reduced.matches?Math.floor(+linked.dataset.count/2):undefined);
  }
  clip.onended=()=>{
    if(repeat.value==='all')select(choices[(choices.indexOf(current)+1)%choices.length]);
  };
  speed.onchange=()=>{clip.defaultPlaybackRate=clip.playbackRate=+speed.value};
  repeat.onchange=()=>{clip.loop=repeat.value==='one'};
  panel.onchange=()=>{
    renderLayout();
    const rect=pair.getBoundingClientRect();
    if(rect.top<65 || rect.bottom>innerHeight)center(pair);
  };
  bar.oninput=()=>seek(+bar.value);
  el('step-back').onclick=()=>seek(+bar.value-1);
  el('step-next').onclick=()=>seek(+bar.value+1);
  el('reel-viewport').onkeydown=e=>{
    if(e.key===' ')el('clip-toggle').click();
    else if(e.key==='ArrowLeft')el('step-back').click();
    else if(e.key==='ArrowRight')el('step-next').click();
    else return;
    e.preventDefault();
  };
  const expand=el('reel-expand');
  expand.hidden=!(pair.requestFullscreen||clip.webkitEnterFullscreen);
  expand.onclick=async()=>{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(pair.requestFullscreen)await pair.requestFullscreen();
    else clip.webkitEnterFullscreen();
  };
  document.addEventListener('fullscreenchange',()=>{
    expand.setAttribute('aria-label',document.fullscreenElement===pair?'Exit fullscreen':'Fullscreen comparison');
  });
  el('inspect-frame').onclick=()=>{
    reel.run(false);
    window.dispatchEvent(new CustomEvent('open-scene',{detail:{
      scene:current.dataset.scene,frame:frameOf(clip,fps,count)
    }}));
  };
  window.addEventListener('open-clip',event=>{
    repeat.value='one';
    clip.loop=true;
    select(choices.find(b=>b.dataset.scene===event.detail.scene),event.detail.frame);
    center(pair);
  });

  const fit=el('fit-video'),time=el('fit-time'),range=el('fit-range');
  // Frame numbers in the graph, film links and candidate viewer always refer to
  // the original track. The excerpt changes playback speed, never the samples.
  const ranges={
    turn:{start:27,count:58,fps:12,file:'turn',poster:'turn'},
    full:{start:0,count:151,fps:24,file:'comparison',poster:'start'}
  };
  let data,shown=-1,part=ranges.turn;
  range.value='turn';
  const includesFrame=(segment,i)=>i>=segment.start && i<segment.start+segment.count;
  function showFit(){
    const i=part.start+frameOf(fit,part.fps,part.count);
    if(shown===i)return;
    shown=i;
    time.value=i;
    time.setAttribute('aria-valuetext','Frame '+(i+1)+' of 151');
    el('fit-clock').textContent=stamp(i,151);
    el('fit-cursor').setAttribute('transform','translate('+(i/150*1000)+' 0)');
    if(data){
      el('local-fit').textContent=(data.framewise[i]/data.joint[0]).toFixed(2)+'×';
      el('shared-fit').textContent=(data.joint[i]/data.joint[0]).toFixed(2)+'×';
      const [a,b]=data.choices[i];
      el('local-choice').textContent='Frame-wise '+('ABC'[a]);
      el('joint-choice').textContent='Track-level '+('ABC'[b]);
      el('local-choice').parentElement.classList.toggle('changed',a!==b);
    }
  }
  const compare=preview(fit,el('fit-play'),'fit comparison',showFit);
  function setRange(name,i){
    if(ranges[name]!==part){
      part=ranges[name];
      range.value=name;
      fit.poster='assets/grounding/'+part.poster+'.webp';
      fit.src='assets/grounding/'+part.file+'.mp4';
      fit.preload='auto';
      fit.load();
    }
    compare.seek((i-part.start+.1)/part.fps);
  }
  range.onchange=()=>{
    const play=!fit.paused;
    compare.run(false);
    setRange(range.value,ranges[range.value].start);
    inspect();
    compare.run(play);
  };
  function inspect(){
    if(!data || shown<0 || !fit.paused)return;
    window.dispatchEvent(new CustomEvent('match-frame',{detail:{
      index:shown, choices:data.choices[shown],
      scale:data.framewise[shown]/data.joint[shown]
    }}));
  }
  fit.addEventListener('seeked',inspect);
  fit.addEventListener('pause',inspect);
  window.addEventListener('inspect-fit',e=>{
    if(Number.isInteger(e.detail))jump(e.detail);
    else compare.run(false);
    showFit();
    inspect();
  });
  function jump(i){
    compare.run(false);
    setRange(includesFrame(part,i)?range.value:'full',i);
    inspect();
  }
  time.oninput=()=>jump(+time.value);
  all('[data-jump]').forEach(b=>b.onclick=()=>jump(+b.dataset.jump));
  el('next-choice').onclick=()=>{
    const n=data.choices.length;
    for(let j=1;j<=n;j++){
      const next=(shown+j)%n;
      const [a,b]=data.choices[next];
      if(a!==b){jump(next);break}
    }
  };
  fetch('assets/grounding/scales.json?v=6').then(r=>r.json()).then(values=>{
    data=values;
    const curve=series=>series.map((v,i)=>(i?'L':'M')+(i/150*1000)+' '+(74-60*v/data.joint[0])).join(' ');
    el('local-line').setAttribute('d',curve(data.framewise));
    el('shared-line').setAttribute('d',curve(data.joint));
    el('local-choice').parentElement.hidden=false;
    shown=-1;
    showFit();
    inspect();
  }).catch(()=>{
    document.querySelector('.scale-key').hidden=true;
    document.querySelector('.plot').classList.add('no-plot');
  });
})();
