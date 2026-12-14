/* A secondary, non-spatial workflow view. Even cyclic drafts remain editable. */
(function(root){
  'use strict';
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  function render(el,c,selected,choose){
    const byId=new Map(c.stations.map((s,i)=>[s.id,{s,i,n:0,col:0}]));
    const list=[...byId.values()];
    for(const v of list)for(const r of v.s.routes)byId.get(r.to).n++;
    const todo=list.filter(v=>!v.n);
    for(let i=0;i<todo.length;i++){
      const v=todo[i];
      for(const r of v.s.routes){
        const t=byId.get(r.to);
        t.col=Math.max(t.col,v.col+1);
        if(!--t.n)todo.push(t);
      }
    }
    if(todo.length!==list.length)list.forEach((v,i)=>{v.col=Math.floor(i/4);});
    const cols=Array.from({length:Math.max(...list.map(v=>v.col))+1},()=>[]);
    list.forEach(v=>cols[v.col].push(v));
    const gap=201,h=Math.max(...cols.map(col=>col.length))*94+32,w=cols.length*gap-48;
    cols.forEach((col,i)=>col.forEach((v,j)=>{
      v.x=i*gap+8;v.y=h/2-29+94*(j-(col.length-1)/2);
    }));
    let lines='',boxes='';
    for(const {s,i,x,y} of list){
      const seen=new Set();
      for(const r of s.routes){
        if(seen.has(r.to))continue;
        seen.add(r.to);
        const t=byId.get(r.to), a=x+136,b=y+29,d=t.x-6,f=t.y+29, step=30;
        const color=s.id===selected||t.s.id===selected?'#e56d32':'#91aaa9';
        lines+='<path d="M '+a+' '+b+' C '+(a+step)+' '+b+' '+(d-step)+' '+f+' '+d+' '+f+'" fill="none" stroke="'+color+'" stroke-width="2"/><path d="M '+(d-2)+' '+(f-4)+' l 8 4 -8 4z" fill="'+color+'"/>';
      }
      const title=s.type==='source'?'Intake':s.type==='sink'?'Dispatch':s.servers+' × '+s.seconds+' s';
      boxes+='<button id="node'+i+'" aria-pressed="'+(s.id===selected)+'" title="'+esc(s.name)+'" class="node" style="left:'+x+'px;top:'+y+'px"><span>'+esc(s.name)+'</span><small>'+String(i+1).padStart(2,'0')+' · '+title+'</small></button>';
    }
    el.innerHTML='<div class="graph" style="width:'+w+'px;height:'+h+'px"><svg width="'+w+'" height="'+h+'" aria-hidden="true">'+lines+'</svg>'+boxes+'</div>';
    list.forEach(({s,i})=>{document.getElementById('node'+i).onclick=()=>choose(s.id);});
  }
  root.ShiftFlow={render};
})(globalThis);
