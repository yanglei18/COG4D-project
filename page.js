(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const menu=el('open-nav'), nav=el('nav');
  function toggleMenu(state){
    nav.classList.toggle('open',state);
    menu.setAttribute('aria-expanded',String(state));
  }
  menu.onclick=()=>toggleMenu(!nav.classList.contains('open'));
  document.addEventListener('click',e=>{if(!menu.contains(e.target))toggleMenu(false)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false)});
  const sectionWatch=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const link=nav.querySelector('[href="#'+entry.target.id+'"]');
      link.classList.toggle('active',entry.isIntersecting);
    }
  },{rootMargin:'-18% 0px -58%'});
  document.querySelectorAll('section.block').forEach(s=>sectionWatch.observe(s));
  const film=el('film'), cover=el('film-play');
  const chapters=[...document.querySelectorAll('[data-start]')];
  // Keep captions clear of Figure 2. Fullscreen players need their native track.
  const language=el('subtitle-language'), caption=el('caption-line');
  const tracks=Array.from(film.textTracks);
  function writeCaption(){
    const current=tracks.find(t=>t.language===language.value);
    caption.lang=language.value||'en';
    caption.textContent=current?.activeCues?.[0]?.text||'';
  }
  const fullscreen=()=>document.fullscreenElement===film||film.webkitDisplayingFullscreen;
  function setCaptions(native=fullscreen()){
    tracks.forEach(track=>{
      const desired=track.language===language.value ? (native?'showing':'hidden') : 'disabled';
      if(track.mode!==desired)track.mode=desired;
    });
    writeCaption();
  }
  if(tracks.length){
    language.parentElement.parentElement.hidden=false;
    language.value=tracks.find(t=>t.mode==='showing')?.language||
      (navigator.language.startsWith('zh')?'zh-Hans':'en');
    language.onchange=()=>setCaptions();
    tracks.forEach(t=>t.addEventListener('cuechange',writeCaption));
    film.textTracks.addEventListener('change',()=>{
      const visible=tracks.find(t=>t.mode==='showing');
      if(visible)language.value=visible.language;
      else if(tracks.every(t=>t.mode==='disabled'))language.value='';
      if(!fullscreen()&&visible)setCaptions(false);
      writeCaption();
    });
    document.addEventListener('fullscreenchange',()=>setCaptions());
    film.addEventListener('webkitbeginfullscreen',()=>setCaptions(true));
    film.addEventListener('webkitendfullscreen',()=>setCaptions(false));
    setCaptions();
  }
  async function watch(time){
    if(time!==undefined)film.currentTime=time;
    cover.hidden=true;
    try{await film.play()}catch {cover.hidden=false}
  }
  function alignFilm(){
    const rect=film.getBoundingClientRect();
    const header=document.querySelector('header').getBoundingClientRect().bottom;
    const captions=document.querySelector('.film-caption').offsetHeight;
    if(rect.top<header || rect.bottom+captions>innerHeight){
      const room=innerHeight-header-rect.height-captions;
      window.scrollBy({top:rect.top-header-Math.max(6,room/2),behavior:'instant'});
    }
  }
  function showFilm(time){
    watch(time);
    requestAnimationFrame(alignFilm);
  }
  el('watch').onclick=e=>{
    e.preventDefault();
    showFilm();
  };
  cover.onclick=()=>showFilm();
  const frame28Start=85;
  el('replay-28').onclick=()=>showFilm(frame28Start);
  film.onplay=()=>{cover.hidden=true};
  new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting && !fullscreen() && !film.paused)film.pause();
  }).observe(film);
  film.onended=()=>{cover.hidden=false};
  chapters.forEach(button=>button.onclick=()=>showFilm(+button.dataset.start));
  film.ontimeupdate=()=>{
    el('film-inspect').hidden=!(film.currentTime>=frame28Start && film.currentTime<95);
    const active=chapters.filter(b=> +b.dataset.start<=film.currentTime).pop();
    chapters.forEach(b=>b.setAttribute('aria-current',String(b===active)));
  };
  const framework=el('framework'), controls=document.querySelector('.framework-controls');
  const view=framework.querySelector('.framework-view'), diagram=view.querySelector('img');
  const captions=framework.querySelector('figcaption').children;
  const stages=controls.querySelectorAll('button');
  const stageVideo=el('watch-stage');
  const stageTimes=[30,40,50,60];
  const stageNames=['framework','decomposition','completion','grounding'];
  let currentStage=0;
  stageVideo.onclick=()=>showFilm(stageTimes[currentStage]);
  // Crop coordinates refer to the original Figure 2 raster.
  stages.forEach((button,index)=>{
    button.onclick=()=>{
      currentStage=index;
      const at=stageTimes[index];
      const stamp=[Math.floor(at/60),at%60].map(v=>String(v).padStart(2,'0')).join(':');
      stageVideo.lastChild.textContent='Watch '+stageNames[index]+' · '+stamp;
      const [x,y,width,height]=button.dataset.crop.split(' ').map(Number);
      framework.classList.toggle('focused',index!==0);
      view.style.aspectRatio=width+'/'+height;
      diagram.style.width=(3200/width*100)+'%';
      diagram.style.left=(-x/width*100)+'%';
      diagram.style.top=(-y/height*100)+'%';
      stages.forEach((stage,i)=>{
        stage.setAttribute('aria-pressed',String(i===index));
        captions[i].hidden=i!==index;
      });
    };
  });
  captions[0].hidden=false;
  controls.hidden=false;
  const links=el('links'), lines=el('lines');
  function add(tag,attrs,parent=lines) {
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    parent.appendChild(node);
    return node;
  }
  Promise.all(['links','lifted'].map(name=>fetch('assets/matches/'+name+'.json').then(r=>r.json()))).then(([points,pairs])=>{
    const slider=el('match-id');
    function pick(i){
      const pair=pairs[i];
      slider.value=i+1;
      el('match-number').textContent=String(i+1).padStart(2,'0')+' / 12';
      el('observed-xy').textContent='Source pixel ('+pair.sourcePixel.join(', ')+')';
      el('render-xy').textContent='Render pixel ('+pair.renderPixel.join(', ')+')';
      el('canonical-index').textContent='Canonical point #'+pair.pointIndex;
      el('scene-xyz').textContent='('+pair.scene.map(x=>x.toFixed(4)).join(', ')+')';
      el('canonical-xyz').textContent='('+pair.canonical.map(x=>x.toFixed(4)).join(', ')+')';
      for(const [k,group] of [...lines.children].entries())group.classList.toggle('current',i===k);
    }
    points.forEach(([u,v,s,t],i)=>{
      const color=['#8affea','#f9da8a','#bdb5ff','#7ee5ff'][i%4];
      const x=u*452,y=v*330,a=452+s*452,b=t*330;
      const group=add('g',{});
      const curve=add('path',{d:'M '+x+' '+y+' L '+a+' '+b,stroke:color,'stroke-width':1.1,pathLength:1},group);
      curve.style.animationDelay=i*.08+'s';
      for(const [cx,cy] of [[x,y],[a,b]])add('circle',{cx,cy,r:4,stroke:'#071221',fill:color,'stroke-width':1.25},group);
      add('line',{x1:x,y1:y,x2:a,y2:b,stroke:'transparent','stroke-width':10,class:'hit'},group).onclick=()=>pick(i);
    });
    slider.oninput=()=>pick(+slider.value-1);
    pick(+slider.value-1);
    el('inspect').hidden=false;
  }).catch(()=>{links.hidden=true});
  links.onclick=()=>{
    const hide=links.getAttribute('aria-pressed')==='true';
    lines.style.display=hide?'none':'block';
    el('inspect').hidden=hide;
    links.setAttribute('aria-pressed',String(!hide));
    links.textContent=hide?'Show matches':'Hide matches';
  };
  // CSS viewports onto the unaltered supplementary figures, in preview coordinates.
  const figures={
    1:{size:[540,509],columns:[[20,147],[150,278],[281,408],[412,538]],rows:[[5,78],[175,254],[261,337],[344,421],[428,508]]},
    2:{size:[490.4,540],columns:[[17,131],[135,249],[253,367],[371,486]],rows:[[4,74],[175,260],[265,353],[359,446],[452,537]]},
    3:{size:[540,475.7],columns:[[17,143],[149,274],[281,404],[413,534]],rows:[[32,104],[114,198],[206,284],[291,373],[386,470]]}
  };
  const figure=el('figure'),baseline=el('baseline'),moments=[...document.querySelectorAll('.moments button')];
  let moment=0;
  function showFigure(){
    const id=Number(figure.value);
    const {size,columns,rows}=figures[id];
    const inputs=[[[19,148],[149,278],[279,408],[409,538]],[[16,133],[134,251],[252,369],[370,488]],[[16,145],[147,277],[278,407],[408,538]]];
    const [w,h]=size;
    const selected=[0,1+Number(baseline.value),4];
    document.querySelectorAll('.triptych figure div').forEach((item,i)=>{
      const [x,right]=i===0?inputs[id-1][moment]:columns[moment];
      const width=right-x;
      const [y,bottom]=rows[selected[i]];
      item.style.aspectRatio=width+'/'+(bottom-y);
      item.style.backgroundImage='url(assets/paper/supp_visualization_'+id+'.jpg)';
      item.style.backgroundSize=100*w/width+'% '+100*h/(bottom-y)+'%';
      item.style.backgroundPosition=100*x/(w-width)+'% '+100*y/(h-bottom+y)+'%';
    });
    el('baseline-name').textContent=baseline.selectedOptions[0].textContent;
    el('source-figure').href='assets/COG4D.pdf#page='+(11+id);
    el('source-figure').firstChild.textContent='Figure S'+id+' ';
    moments.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===moment)));
  }
  figure.onchange=baseline.onchange=showFigure;
  moments.forEach((b,i)=>b.onclick=()=>{moment=i;showFigure()});
  const preload=new IntersectionObserver(entries=>{
    if(entries[0].isIntersecting){showFigure();preload.disconnect()}
  },{rootMargin:'450px'});
  preload.observe(el('comparison'));
  const copy=el('copy'),feedback=copy.querySelector('span');
  let reset;
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(el('bib').textContent);
      feedback.textContent='Copied';
    }catch{
      const range=document.createRange();
      range.selectNodeContents(el('bib'));
      const selection=getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      feedback.textContent='Text selected';
    }
    clearTimeout(reset);
    reset=setTimeout(()=>{feedback.textContent='Copy citation'},2200);
  };
})();
