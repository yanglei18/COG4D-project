(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const folder='assets/grounding/views/';
  const panel=el('proposal-panel'), grid=el('proposal-grid'), label=el('proposal-readout');
  const open=el('show-pairs'),lines=el('toggle-rays');
  let version=0, current, cards=[];
  function setPanel(state){
    panel.hidden=!state;
    open.setAttribute('aria-expanded',String(state));
    open.querySelector('span').textContent=state?'Close matches':'Inspect this frame';
    if(!state){version++;current=null;cards=[];grid.replaceChildren()}
  }
  function request(frame,fromFilm=false){
    setPanel(true);
    grid.style.setProperty('--n',3);
    window.dispatchEvent(new CustomEvent('inspect-fit',{detail:frame}));
    if(fromFilm || panel.getBoundingClientRect().top+350>innerHeight) {
      document.querySelector('.scale-demo .scale-key').scrollIntoView({block:'start',behavior:'instant'});
    }
  }
  open.onclick=()=>panel.hidden ? request() : setPanel(false);
  const firstFrame=+el('fit-time').min;
  document.querySelectorAll('.match-actions [data-jump]').forEach(b=>b.onclick=()=>request(+b.dataset.jump));
  const differences=window.cog4dTurn.choices.flatMap(([a,b],i)=>a===b?[]:[firstFrame+i]);
  el('next-choice').onclick=()=>request(differences.find(f=>f>+el('fit-time').value) ?? differences[0]);
  el('film-inspect').onclick=()=>{
    el('film').pause();
    request(firstFrame,true);
  };
  const requested=Number(new URLSearchParams(location.search).get('fit'));
  // Keep the old film link pointing to the current example.
  const target=requested===27 ? firstFrame : requested;
  if(location.hash==='#grounding' && Number.isInteger(target) && target>=firstFrame && target<=+el('fit-time').max){
    window.addEventListener('load',()=>requestAnimationFrame(()=>request(target,true)),{once:true});
  }
  el('fit-video').addEventListener('play',()=>setPanel(false));
  function draw({canvas,obs,render,pairs}){
    const ctx=canvas.getContext('2d'),w=canvas.width/2,h=canvas.height;
    const scale=Math.min((w-36)/obs.width,(h-30)/obs.height);
    const dx=(w-obs.width*scale)/2,dy=(h-obs.height*scale)/2;
    ctx.fillStyle='#02060c';
    ctx.fillRect(0,0,w*2,h);
    [obs,render].forEach((img,j)=>{
      ctx.drawImage(img,dx+w*j,dy,img.width*scale,img.height*scale);
    });
    ctx.fillStyle='#ffffff27';
    ctx.fillRect(w-1,0,2,h);
    if(lines.getAttribute('aria-pressed')==='false')return;
    pairs.forEach(([u,v,x,y],k)=>{
      const a=dx+u*obs.width*scale,b=dy+v*obs.height*scale;
      const c=w+dx+x*obs.width*scale,d=dy+y*obs.height*scale;
      const color=['#6cfbea','#ffc17c','#d3c0ff','#88cfff'][k%4];
      ctx.strokeStyle=color+'cf'; ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();
      for(const [px,py] of [[a,b],[c,d]]){
        ctx.fillStyle=color;ctx.strokeStyle='#001627';
        ctx.beginPath();ctx.arc(px,py,5.3,0,Math.PI*2);ctx.fill();ctx.stroke();
      }
    });
  }
  lines.onclick=()=>{
    const hide=lines.getAttribute('aria-pressed')==='true';
    lines.setAttribute('aria-pressed',String(!hide));
    lines.textContent=hide?'Show matches':'Hide matches';
    cards.forEach(draw);
  };
  async function load(path){
    const img=new Image();
    img.src=folder+path+'.webp';
    await img.decode();
    return img;
  }
  window.addEventListener('match-frame',async e=>{
    const {index:i,choices:[a,b],scale}=e.detail;
    if(panel.hidden || current===i)return;
    current=i;
    el('replay-28').hidden=i+1!==firstFrame;
    const ticket=++version;
    grid.classList.add('waiting');
    label.textContent='Loading frame '+(i+1)+'…';
    try{
      const options=window.cog4dTurn.pairs[i];
      const ids=Object.keys(options).map(Number);
      const [obs,...renders]=await Promise.all(['obs',...ids].map(n=>load(i+'/'+n)));
      if(ticket!==version)return;
      const group=document.createDocumentFragment();
      cards=ids.map((id,k)=>{
        const fig=document.createElement('figure');
        const node=document.createElement('figcaption');
        const item=options[id],name='View '+'ABC'[id];
        node.textContent=name+' · '+item.count+' matches';
        fig.append(node);
        const canvas=document.createElement('canvas');
        canvas.width=780;canvas.height=440;
        canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label','Masked observation on the left and '+name+' on the right');
        fig.append(canvas);
        const badges=document.createElement('div');
        for(const [choice,text,type] of [[a,'Frame-wise','independent'],[b,'Track-level','track']]){
          if(choice!==id)continue;
          const badge=document.createElement('span');
          badge.className=type;badge.textContent=text;badges.append(badge);
        }
        if(!badges.childNodes.length)badges.textContent='Not selected';
        fig.append(badges);group.append(fig);
        return {canvas,obs,render:renders[k],pairs:item.links};
      });
      grid.style.setProperty('--n',ids.length);
      grid.dataset.count=ids.length;
      grid.replaceChildren(group);
      cards.forEach(draw);
      const picked=a===b?'Both fits choose '+'ABC'[a]+'.':
        'Frame-wise selects '+'ABC'[a]+'. The joint fit selects '+'ABC'[b]+'.';
      const delta=(Math.abs(scale-1)*100).toFixed(1);
      const detail=i+1===28?'C has fewer matches than B (515 vs 853). The joint fit scores how well the 3D pairs agree with the current scale and pose.':
        a!==b && Math.abs(scale-1)<.01?'The choices differ even though the scales are within 1% of each other.':
        'The frame-wise scale is '+(delta==='0.0'?'within 0.1% of':delta+'% '+(scale>1?'above':'below'))+' the shared scale.';
      label.textContent='Frame '+String(i+1).padStart(3,'0')+' · '+picked+' '+detail;
    }catch{
      if(ticket!==version)return;
      grid.replaceChildren();current=null;
      label.textContent='Could not load this frame. Select another frame or try again.';
    }finally{
      if(ticket===version)grid.classList.remove('waiting');
    }
  });
})();
