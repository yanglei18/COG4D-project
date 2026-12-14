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
  const showcase=document.querySelector('.showcase'),previews=all('[data-preview]');
  // Two consecutive 13 s cuts share the same stage timings.
  const scenes=['crossing','shuttle'];
  const previewIndex=()=>teaser.currentTime>=13?1:0;
  const previewDetail=()=>previewIndex()?'Two objects · Refined poses':'V2X-Real · Two vehicles';
  let stage=-1;
  function showStage(){
    const shot=previewIndex(), t=teaser.currentTime-Number(previews[shot].dataset.preview);
    const index=stages.findLastIndex(b=>t>=+b.dataset.seek);
    if(index+shot*stages.length===stage)return;
    stage=index+shot*stages.length;
    if(!showcase.hidden)el('art-detail').textContent=previewDetail();
    el('teaser-title').textContent=names[index];
    stages.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
    previews.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===shot)));
  }
  const intro=preview(teaser,el('teaser-play'),'preview',showStage);
  if(reduced.matches)intro.seek(263/24);
  let heroFrames;
  fetch('assets/hero/timing.json?v=7').then(r=>r.json()).then(frames=>{
    if(frames.length!==624)return;
    heroFrames=frames;
    el('teaser-open').hidden=false;
    el('teaser-open').onclick=()=>{
      intro.run(false);
      reel.run(false);
      const frame=frames[frameOf(teaser,24,frames.length)];
      window.dispatchEvent(new CustomEvent('open-scene',{detail:{scene:scenes[previewIndex()],frame}}));
    };
  }).catch(()=>{el('teaser-open').hidden=true});
  previews.forEach(b=>b.onclick=()=>{
    intro.seek(+b.dataset.preview);
    intro.run(true);
  });
  stages.forEach(b=>b.onclick=()=>{
    intro.run(false);
    intro.seek(+previews[previewIndex()].dataset.preview + Number(b.dataset.seek));
  });
  el('art-mode').onclick=()=>{
    const rotate=!showcase.hidden;
    showcase.hidden=rotate;
    el('orb').hidden=document.querySelector('.tools').hidden=!rotate;
    el('art-mode').firstChild.textContent=rotate?'Show scene ':'Rotate a 3D object ';
    el('art-detail').textContent=rotate?'Reconstructed ball':previewDetail();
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
  const spatial=el('spatial'), panel=el('panel'), labels=all('[data-panel]');
  const compact=matchMedia('(max-width: 720px)');
  const study=el('study'),studyOpen=el('study-open');
  let studyFrames;
  function showStudy(traffic){
    el('traffic-study').hidden=!traffic;
    if(!traffic){ study.pause();return }
    if(!study.poster)study.poster='assets/clips/boulevard-study.webp';
    if(!studyFrames){
      studyFrames=fetch('assets/clips/boulevard-frames.json')
        .then(r=>r.json()).then(frames=>{
          const n=+el('clips-traffic').querySelector('[data-scene="boulevard"]').dataset.count;
          if(frames.length!==324 || frames.some(i=>!Number.isInteger(i)||i<0||i>=n))return;
          studyOpen.hidden=false;
          studyOpen.onclick=()=>{
            // The poster comes from playback frame 78 (source index 177).
            const frame=frames[study.readyState<2 ? 78 : frameOf(study,24,frames.length)];
            study.pause();
            reel.run(false);
            window.dispatchEvent(new CustomEvent('open-scene',{detail:{scene:'boulevard',frame,overhead:true}}));
          };
        }).catch(()=>{studyOpen.hidden=true});
    }
  }
  el('study-play').onclick=()=>{
    study.controls=true;
    study.play().catch(()=>{el('study-play').hidden=true});
  };
  study.onplay=()=>{el('study-play').hidden=true;reel.run(false)};
  study.onended=()=>{study.controls=false;el('study-play').hidden=false};
  clip.addEventListener('play',()=>study.pause());
  new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting && !study.matches(':fullscreen') && !study.webkitDisplayingFullscreen)study.pause();
  }).observe(study);
  const groups=all('.demo-groups button');
  const collection=button=>el(button.getAttribute('aria-controls'));
  let preferSpatial=false, wide=false,autoLayout=true;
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
    el('featured').lastChild.textContent=compact.matches?' Traffic':' Traffic · 3 views';
    spatial.setAttribute('aria-pressed',String(wide));
    spatial.querySelector('span').textContent=wide?'2 views':'3 views';
    spatial.title=wide?'Show input and reconstruction':'Add observed points and rotate both 3D views';
    labels.forEach(button=>{
      const single=layout===button.dataset.panel;
      button.setAttribute('aria-pressed',String(single));
      button.setAttribute('aria-label',single?'Show all views':
        button.dataset.panel==='input'?'Enlarge input video':'Enlarge reconstruction');
    });
    el('observed-label').hidden=!(wide && layout==='both');
    el('reel-result').textContent=wide?'Completed mesh':'COG4D reconstruction';
    el('view-note').hidden=!wide;
    clip.setAttribute('aria-label',wide?'Input, observed points and mesh in sync':'Synchronized input and reconstruction');
  }
  function setSpatial(value){
    if(value===wide)return;
    const i=frameOf(clip,fps,count), running=!clip.paused;
    preferSpatial=wide=value;
    panel.value='both';
    renderLayout();
    swapClip();
    reel.seek((i+.1)/fps);
    reel.run(running);
  }
  spatial.onclick=()=>{autoLayout=false;setSpatial(!wide)};
  compact.addEventListener('change',()=>{
    if(autoLayout && current.parentElement.id==='clips-traffic' && panel.value==='both')setSpatial(!compact.matches);
    else renderLayout();
  });
  el('featured').onclick=()=>{
    autoLayout=true;
    preferSpatial=!compact.matches;
    repeat.value='one';
    clip.loop=true;
    panel.value='both';
    select(choices.find(b=>b.dataset.scene==='boulevard'));
    center(pair);
  };
  clip.addEventListener('error',()=>{
    if(wide){autoLayout=false;setSpatial(false)}
  });
  function select(b,frame){
    if(!b)return;
    const spatialView=preferSpatial && b.hasAttribute('data-spatial');
    const changed=current!==b || wide!==spatialView;
    current=b;
    groups.forEach(group=>{
      const row=collection(group);
      row.hidden=!row.contains(b);
      group.setAttribute('aria-pressed',String(!row.hidden));
    });
    fps=+b.dataset.fps;
    count=+b.dataset.count;
    bar.max=count-1;
    choices.forEach(item=>item.setAttribute('aria-pressed',String(item===b)));
    el('reel-name').textContent=b.querySelector('span').textContent;
    el('reel-source').textContent=b.dataset.fit;
    el('reel-note').textContent=b.dataset.note;
    el('inspect-frame').hidden=!b.dataset.scene;
    const traffic=b.parentElement.id==='clips-traffic';
    el('traffic-paths').hidden=!traffic;
    showStudy(traffic);
    el('explore-list').hidden=!!b.dataset.scene;
    wide=spatialView;
    renderLayout();
    if(changed)swapClip();
    if(frame!==undefined)seek(frame);
    else {
      if(!changed)reel.seek(0);
      reel.run(true);
    }
    showFrame();
  }
  groups.forEach(group=>group.onclick=()=>{
    const row=collection(group);
    if(!row.hidden)return;
    panel.value='both';
    autoLayout=true;
    preferSpatial=row.id==='clips-traffic' && !compact.matches;
    repeat.value='one';
    clip.loop=true;
    select(row.querySelector('[data-clip]'));
  });
  el('see-demos').onclick=()=>{
    const scene=showcase.hidden?'rail':scenes[previewIndex()];
    const b=choices.find(item=>item.dataset.scene===scene);
    autoLayout=true;
    preferSpatial=scene==='crossing' && !compact.matches;
    repeat.value='one';
    clip.loop=true;
    panel.value='both';
    const still=teaser.paused || reduced.matches;
    const frame=showcase.hidden?0:heroFrames?.[frameOf(teaser,24,heroFrames.length)]??0;
    select(b,still?frame:undefined);
  };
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
    autoLayout=false;
    preferSpatial=params.get('view')==='spatial';
    repeat.value='one';
    clip.loop=true;
    select(linked,reduced.matches?Math.floor(+linked.dataset.count/2):undefined);
  }else if(location.hash==='#traffic-study'){
    preferSpatial=!compact.matches;
    repeat.value='one';
    clip.loop=true;
    select(choices.find(b=>b.dataset.scene==='boulevard'),26);
    el('traffic-study').scrollIntoView({block:'center',behavior:'instant'});
  }
  clip.onended=()=>{
    if(repeat.value==='all'){
      const next=choices[(choices.indexOf(current)+1)%choices.length];
      if(autoLayout)preferSpatial=next.parentElement.id==='clips-traffic' && !compact.matches;
      select(next);
    }
  };
  speed.onchange=()=>{clip.defaultPlaybackRate=clip.playbackRate=+speed.value};
  repeat.onchange=()=>{clip.loop=repeat.value==='one'};
  panel.onchange=()=>{
    renderLayout();
    const rect=pair.getBoundingClientRect();
    if(rect.top<65 || rect.bottom>innerHeight)center(pair);
  };
  labels.forEach(button=>button.onclick=()=>{
    panel.value=panel.value===button.dataset.panel?'both':button.dataset.panel;
    panel.onchange();
  });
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
    else if(pair.requestFullscreen){
      try{await pair.requestFullscreen()}
      catch{clip.webkitEnterFullscreen?.()}
    }else clip.webkitEnterFullscreen();
  };
  document.addEventListener('fullscreenchange',()=>{
    expand.setAttribute('aria-label',document.fullscreenElement===pair?'Exit fullscreen':'Fullscreen comparison');
  });
  function inspectScene(overhead){
    reel.run(false);
    window.dispatchEvent(new CustomEvent('open-scene',{detail:{
      scene:current.dataset.scene,frame:frameOf(clip,fps,count),overhead
    }}));
  }
  el('inspect-frame').onclick=()=>inspectScene(false);
  el('traffic-paths').onclick=()=>inspectScene(true);
  window.addEventListener('open-clip',event=>{
    const from=choices.find(b=>b.dataset.scene===event.detail.scene);
    if(!from)return;
    if(current.parentElement!==from.parentElement){
      autoLayout=true;
      preferSpatial=from.parentElement.id==='clips-traffic' && !compact.matches;
      panel.value='both';
    }
    repeat.value='one';
    clip.loop=true;
    select(from,event.detail.frame);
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
  el('fit-differences').setAttribute('d',selections.map(([a,b],i)=>
    a===b?'':'M'+plotX(i)+' 0V78').join(' '));
  const examples=all('.match-actions [data-jump]');
  let shown=-1;
  function showFit(){
    const i=frameOf(fit,fitFps,fitCount);
    if(shown===i)return;
    shown=i;
    time.value=firstFrame+i;
    const label='Frame '+pad(firstFrame+i);
    el('fit-clock').textContent=label;
    el('fit-cursor').setAttribute('transform','translate('+plotX(i)+' 0)');
    el('local-fit').textContent=(framewise[i]/shared).toFixed(2)+'×';
    const [a,b]=selections[i];
    el('local-choice').textContent='View '+'ABC'[a];
    el('joint-choice').textContent='View '+'ABC'[b];
    el('fit-status').textContent=a===b?'Same view':'Different views';
    el('fit-status').classList.toggle('changed',a!==b);
    time.setAttribute('aria-valuetext',label+', frame-wise view '+'ABC'[a]+' at '+
      el('local-fit').textContent+', track-level view '+'ABC'[b]+' at 1.00×');
    examples.forEach(b=>b.setAttribute('aria-current',String(fit.paused && +b.dataset.jump===firstFrame+i)));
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
  fit.addEventListener('play',()=>examples.forEach(b=>b.removeAttribute('aria-current')));
})();
