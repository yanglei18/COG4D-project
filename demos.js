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
  const extras=el('more-clips');
  const gallery=el('multi-clips'), filters=all('#demo-groups [data-filter]');
  const mainClips=choices.filter(b=>gallery.contains(b));
  function filterClips(group){
    gallery.dataset.group=group;
    filters.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===group)));
    mainClips.forEach(b=>b.hidden=group!=='all' && b.dataset.group!==group);
  }
  function playGroup(group){
    filterClips(group);
    const first=mainClips.find(b=>!b.hidden);
    repeat.value='all';
    clip.loop=false;
    select(first,reduced.matches?Math.floor(+first.dataset.count/2):undefined);
  }
  filters.forEach(b=>b.onclick=()=>playGroup(b.dataset.filter));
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
    el('reel-result').textContent=wide?'Completed meshes':'Meshes + scene points';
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
    // The 4D viewer can jump back to a clip outside the current filter.
    if(b.hidden)filterClips(b.dataset.group);
    const changed=current!==b;
    current=b;
    if(extras.contains(b))extras.open=true;
    repeat.options[0].textContent=extras.contains(b)?'Play extras':'Play demos';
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
    if(frame!==undefined){
      // Seeking again at the last displayed frame can rewind a looping video.
      if(!changed && clip.readyState>=2 && frameOf(clip,fps,count)===frame)reel.run(false);
      else seek(frame);
    }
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
  const group=params.get('group');
  const linked=choices.find(b=>b.dataset.clip===params.get('demo'));
  if(linked && location.hash==='#demos'){
    preferSpatial=params.get('view')==='spatial';
    repeat.value='one';
    clip.loop=true;
    select(linked,reduced.matches?Math.floor(+linked.dataset.count/2):undefined);
  }else if(location.hash==='#demos' && filters.some(b=>b.dataset.filter===group)){
    playGroup(group);
  }
  clip.onended=()=>{
    if(repeat.value!=='all')return;
    const list=Array.from(current.parentElement.querySelectorAll('[data-clip]:not([hidden])'));
    select(list[(list.indexOf(current)+1)%list.length]);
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

  // Public frame numbers refer to the source video. The clip and arrays start at zero.
  const fit=el('fit-video'), time=el('fit-time');
  const firstFrame=+time.min, fitCount=+time.max-firstFrame+1, fitFps=12;
  const {framewise,shared,choices:selections}=window.cog4dTurn;
  const plotX=i=>i/(fitCount-1)*1000;
  const plotY=v=>39-260*(v/shared-1);
  el('local-line').setAttribute('d',framewise.map((v,i)=>(i?'L':'M')+plotX(i)+' '+plotY(v)).join(' '));
  el('shared-line').setAttribute('d','M0 39H1000');
  el('shared-fit').textContent='1.00×';
  const selection=el('local-choice').parentElement;
  selection.hidden=false;
  let shown=-1;
  function showFit(){
    const i=frameOf(fit,fitFps,fitCount);
    if(shown===i)return;
    shown=i;
    time.value=firstFrame+i;
    const label='Frame '+pad(firstFrame+i);
    time.setAttribute('aria-valuetext',label);
    el('fit-clock').textContent=label;
    el('fit-cursor').setAttribute('transform','translate('+plotX(i)+' 0)');
    el('local-fit').textContent=(framewise[i]/shared).toFixed(2)+'×';
    const [a,b]=selections[i];
    el('local-choice').textContent='Frame-wise '+('ABC'[a]);
    el('joint-choice').textContent='Track-level '+('ABC'[b]);
    selection.classList.toggle('changed',a!==b);
  }
  const compare=preview(fit,el('fit-play'),'fit comparison',showFit);
  showFit();
  function inspect(){
    if(!fit.paused)return;
    showFit();
    window.dispatchEvent(new CustomEvent('match-frame',{detail:{
      index:firstFrame+shown-1, choices:selections[shown], scale:framewise[shown]/shared
    }}));
  }
  fit.addEventListener('seeked',inspect);
  fit.addEventListener('pause',inspect);
  function jump(frame){
    compare.run(false);
    if(frame>=firstFrame && frame<=+time.max)compare.seek((frame-firstFrame+.1)/fitFps);
    inspect();
  }
  window.addEventListener('inspect-fit',e=>jump(e.detail));
  time.oninput=()=>jump(+time.value);
  all('[data-jump]').forEach(b=>b.onclick=()=>jump(+b.dataset.jump));
  el('next-choice').onclick=()=>{
    for(let j=1;j<=fitCount;j++){
      const next=(shown+j)%fitCount;
      const [a,b]=selections[next];
      if(a!==b){jump(firstFrame+next);break}
    }
  };
})();
