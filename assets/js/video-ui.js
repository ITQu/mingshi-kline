/* 命势 K-LINE · 人生 K 线短片 · 弹层 UI（assets/js/video-ui.js）｜API：window.MingshiVideoStudio = { open(opts?), close(), mount() }
   懒加载（同源 ?v=1 各一次，8s 超时）：figures→pricing→script→renderer→music→export→pay→share｜DOM 全自建，样式见 assets/css/video.css，不读写 localStorage。 */
(function(w,d){
 'use strict';
 /* 0. 常量 */
 var DEPS=[
  {u:'assets/data/figures.js',g:'MingshiFigures',l:'古人模板'},
  {u:'assets/js/video-pricing.js',g:'MingshiPricing',l:'定价'},
  {u:'assets/js/video-script.js',g:'MingshiVideoScript',l:'脚本',r:1},
  {u:'assets/js/video-renderer.js',g:'MingshiVideoRenderer',l:'画面渲染',r:1},
  {u:'assets/js/video-music.js',g:'MingshiVideoMusic',l:'配乐'},
  {u:'assets/js/video-export.js',g:'MingshiVideoExport',l:'导出',r:1},
  {u:'assets/js/video-pay.js',g:'MingshiPay',l:'解锁'},
  {u:'assets/js/video-share.js',g:'MingshiVideoShare',l:'分享'}
 ];
 var FIG=DEPS[0].u,WM='命势 K-LINE · 预览版',FREE=12,FPS=30,AUTO='poem';
 var THEMES={auto:1,ember:1,jade:1,gold:1},MUSICS={auto:1,war:1,poem:1,silk:1};
 /* 1. 状态 */
 var S={root:0,els:0,last:0,pend:0,pick:0,opts:0,story:0,eff:0,sc:0,src:'',dep:0,theme:'auto',music:'auto',
  canvas:0,rnd:0,rndWm:0,t:0,dur:0,playing:0,raf:0,from:0,p0:0,
  audio:0,aTimer:0,ctx:0,url:'',blob:0,meta:0,full:0,fname:'',rec:0,busy:0,ac:0,aborted:0,abTimer:0,
  t0:0,recDur:0,shown:0,inerted:[],prevOv:'',keyOn:0};
 var loaded={},pending={},depPs=0,sIO=0,sBusy=0,sWatch=0;
 /* 2. 小工具 */
 function q(id){return S.root?S.root.querySelector('#'+id):null;}
 function num(v,dft){var n=Number(v);return isFinite(n)?n:dft;}
 function isObj(v){return!!v&&typeof v==='object';}
 function isStory(v){return isObj(v)&&!!(v.name||v.id||v.kind||v.nodes);}
 function pad2(n){n=Math.floor(n);return n<10?'0'+n:''+n;}
 function clock(s){s=Math.max(0,Math.floor(s||0));return pad2(Math.floor(s/60))+':'+pad2(s%60);}
 function nowMs(){return(w.performance&&w.performance.now)?w.performance.now():Date.now();}
 function errMsg(e){return(e&&e.message)?String(e.message):(typeof e==='string'?e:'未知原因');}
 function reduced(){var r=0;try{r=!!(w.matchMedia&&w.matchMedia('(prefers-reduced-motion: reduce)').matches);}catch(e){}return r;}
 function focusTo(n){if(!n||!n.focus)return;try{n.focus({preventScroll:true});}catch(e){try{n.focus();}catch(e2){}}}
 function bytes(b){b=num(b,0);return b<1024?Math.round(b)+' B':(b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(1)+' MB');}
 function extOf(m){m=String(m||'').toLowerCase();return m.indexOf('mp4')>=0?'mp4':(m.indexOf('webm')>=0?'webm':'');}
 function norm(v,map){return map[v]?v:'auto';}
 function cloneStory(s){
  var o={},k;
  for(k in s)if(Object.prototype.hasOwnProperty.call(s,k))o[k]=s[k];
  if(s.nodes&&s.nodes.slice)o.nodes=s.nodes.slice();
  return o;
 }
 /* 轻提示：弹层开着时挂在弹层内（不落在 inert 的背景里），关着时挂 body */
 function toast(msg,type){
  var host=S.root||d.body,el;
  if(!host)return;
  el=d.createElement('div');
  el.className='mv-toast'+(type==='error'?' is-error':'');
  el.setAttribute('role',type==='error'?'alert':'status');
  el.textContent=String(msg==null?'':msg);
  host.appendChild(el);
  w.requestAnimationFrame(function(){el.className+=' is-in';});
  setTimeout(function(){
   el.className=el.className.replace(/\s*is-in\b/,'')+' is-out';
   setTimeout(function(){if(el.parentNode)el.parentNode.removeChild(el);},420);
  },3400);
 }
 function note(m){if(S.els&&S.els.note)S.els.note.textContent=m?String(m):'';}
 function bad(m){note(m);toast(m,'error');}
 /* 3. 懒加载：动态注入脚本（每个只加载一次，8s 超时） */
 function loadScript(url){
  if(loaded[url])return w.Promise.resolve(loaded[url]==='ok');
  if(pending[url])return pending[url];
  pending[url]=new w.Promise(function(res){
   var s=d.createElement('script'),done=0,timer;
   function fin(ok){
    if(done)return;
    done=1;
    clearTimeout(timer);
    s.onload=s.onerror=null;
    if(!ok&&s.parentNode){try{s.parentNode.removeChild(s);}catch(e){}}
    loaded[url]=ok?'ok':'fail';
    res(ok);
   }
   timer=setTimeout(function(){fin(0);},8000);
   s.onload=function(){fin(1);};
   s.onerror=function(){fin(0);};
   s.async=false;
   s.src=url+'?v=1';
   (d.head||d.documentElement).appendChild(s);
  });
  return pending[url];
 }
 /* 串行加载；返回 { missing:[必需但缺失], warn:[可选但缺失] } */
 function ensureDeps(){
  if(depPs)return depPs;
  var chain=w.Promise.resolve();
  DEPS.forEach(function(it){
   chain=chain.then(function(){return loadScript(it.u).then(function(){},function(){});});
  });
  depPs=chain.then(function(){
   var info={missing:[],warn:[]},i;
   for(i=0;i<DEPS.length;i++){
    if(w[DEPS[i].g])continue;
    if(DEPS[i].r)info.missing.push(DEPS[i]);else info.warn.push(DEPS[i]);
   }
   S.dep=info;
   try{mount();}catch(e){}// figures.js 到位后补挂古人卡片（#figureStrip 不在则跳过）
   return info;
  });
  return depPs;
 }
 /* 4. 古人卡片（#figureStrip） */
 function figList(){
  var f=w.MingshiFigures,l;
  if(!f)return[];
  l=f.list;
  if(typeof l==='function'){try{l=l();}catch(e){l=0;}}
  return(l&&l.length)?l:[];
 }
 function figGet(id){
  var f=w.MingshiFigures,hit=0,l,i;
  if(!f||id==null)return 0;
  if(typeof f.get==='function'){try{hit=f.get(id);}catch(e){hit=0;}}
  if(hit)return hit;
  l=figList();
  for(i=0;i<l.length;i++)if(l[i]&&String(l[i].id)===String(id))return l[i];
  return 0;
 }
 function figDefault(l){
  for(var i=0;i<l.length;i++)if(l[i]&&l[i].id==='libai')return l[i];
  return l[0]||0;
 }
 function mk(tag,cls,txt){
  var n=d.createElement(tag);
  if(cls)n.className=cls;
  if(txt!=null)n.textContent=String(txt);
  return n;
 }
 function drawStrip(host){
  var l=figList(),i,inner,title,grid,st,card,meta,btn,parts,sp;
  if(!l.length)return 0;
  inner=mk('div','mv-figure-inner');
  title=mk('div','mv-figure-title');
  title.appendChild(mk('b',0,'古人的 K 线'));
  title.appendChild(mk('span',0,'把他的一生做成竖屏短片，只讲已发生的历史'));
  grid=mk('div','mv-figure-grid');
  for(i=0;i<l.length;i++){
   st=l[i]||{};
   card=mk('article','mv-figcard');
   card.appendChild(mk('h4','mv-figcard-name',st.name||'无题'));
   if(st.title)card.appendChild(mk('p','mv-figcard-title',st.title));
   parts=[];
   if(st.era)parts.push(String(st.era));
   if(st.years&&st.years.start&&st.years.end)parts.push(st.years.start+'–'+st.years.end);
   meta=mk('p','mv-figcard-meta',parts.join(' · ')||'史实为骨，演绎为形');
   card.appendChild(meta);
   btn=mk('button','mv-figcard-btn','看他的 K 线');
   btn.type='button';
   if(st.id){
    btn.setAttribute('data-video-figure',String(st.id));
    btn.setAttribute('aria-label','看'+String(st.name||'')+'的 K 线短片');
   }else btn.disabled=true;
   card.appendChild(btn);
   grid.appendChild(card);
  }
  inner.appendChild(title);
  inner.appendChild(grid);
  while(host.firstChild)host.removeChild(host.firstChild);
  host.appendChild(inner);
  host.setAttribute('data-mv-mounted','1');
  return 1;
 }
 function stopWatch(){
  if(sIO){try{sIO.disconnect();}catch(e){}sIO=0;}
 }
 function stripLoad(host){
  if(w.MingshiFigures){if(drawStrip(host)){stopWatch();sWatch=0;}return;}
  if(sBusy)return;
  sBusy=1;
  loadScript(FIG).then(function(){
   sBusy=0;
   if(w.MingshiFigures&&drawStrip(host)){stopWatch();sWatch=0;}
  },function(){sBusy=0;});
 }
 function watchStrip(host){
  if(sWatch)return;
  sWatch=1;
  if(typeof w.IntersectionObserver!=='function')return;// 老浏览器：首次打开短片后由 ensureDeps 回调里补挂
  try{
   sIO=new w.IntersectionObserver(function(es){
    for(var i=0;i<es.length;i++)if(es[i].isIntersecting){stripLoad(host);break;}
   },{rootMargin:'240px 0px'});
   sIO.observe(host);
  }catch(e){sIO=0;}
 }
 /* #figureStrip 容器不存在则跳过；figures.js 未加载时等容器可见再懒加载 */
 function mount(){
  var host=d.getElementById('figureStrip');
  if(!host)return false;
  if(host.getAttribute('data-mv-mounted')==='1'&&host.querySelector('.mv-figcard'))return true;
 if(drawStrip(host)){stopWatch();sWatch=0;return true;}
 setTimeout(function(){stripLoad(host);},0);
 return false;
 }
 /* 5. 授权 / 兼容性 */
 function unlocked(){
  var P=w.MingshiPay,r=0;
  if(P&&typeof P.canExport==='function'){try{r=!!P.canExport('hd');}catch(e){}}
  return r;
 }
 function payStatus(){
  var P=w.MingshiPay,r=0;
  if(P&&typeof P.status==='function'){try{r=P.status();}catch(e){}}
  return r;
 }
 function watermark(){return unlocked()?'':WM;}
 function expLabel(st){
  var exp,dt;
  if(!isObj(st))return'已生效';
  if(st.plan==='lifetime')return'永久有效';
  exp=Number(st.exp);
  if(!isFinite(exp)||exp<=0)return'已生效';
  if(exp>Date.now()+3.15e12)return'永久有效';
  dt=new Date(exp);
  return isNaN(dt.getTime())?'已生效':dt.getFullYear()+'-'+pad2(dt.getMonth()+1)+'-'+pad2(dt.getDate())+' 到期';
 }
 function supported(){
  var E=w.MingshiVideoExport,r;
  if(!E||typeof E.supported!=='function')return{ok:false,reason:'导出模块未加载'};
  try{r=E.supported();if(isObj(r))return r;}catch(e){}
  return{ok:false,reason:'无法检测浏览器的录制能力'};
 }
 /* 6. 模板（固定字符串） */
 var SHELL=
  '<div class="mv-backdrop" data-mv-close="1"></div>'+
  '<div class="mv-panel">'+
   '<header class="mv-head"><div class="mv-head-txt">'+
    '<span class="mv-kicker">LIFE K-LINE · SHORT FILM</span>'+
    '<h2 class="mv-title" id="mvTitle">人生 K 线短片</h2></div>'+
    '<button class="mv-close" type="button" id="mvClose" data-mv-close="1" aria-label="关闭短片工作台">'+
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>'+
   '</header>'+
   '<div class="mv-body" id="mvBody"><div class="mv-loading"><span class="mv-spin" aria-hidden="true"></span>正在准备视频模块…</div></div>'+
  '</div>';
 var READY=
  '<div class="mv-stage">'+
   '<div class="mv-phone"><canvas class="mv-canvas" id="mvCanvas" width="1080" height="1920" aria-label="人生 K 线短片预览画面"></canvas></div>'+
   '<div class="mv-timeline">'+
    '<div class="mv-bar"><i id="mvBar"></i></div>'+
    '<div class="mv-bar-meta"><span class="mv-clock" id="mvClock">00:00 / 00:00</span><span class="mv-spec" id="mvSpec">1080×1920 · 30fps</span></div>'+
   '</div>'+
   '<div class="mv-stage-actions">'+
    '<button class="mv-btn mv-btn-primary" type="button" id="mvPlay">播放预览</button>'+
    '<button class="mv-btn mv-btn-ghost" type="button" id="mvAudio">试听配乐</button>'+
   '</div>'+
  '</div>'+
  '<div class="mv-side">'+
   '<div class="mv-story">'+
    '<span class="mv-story-era" id="mvEra"></span><h3 class="mv-story-name" id="mvName"></h3>'+
    '<p class="mv-story-hook" id="mvHook"></p><p class="mv-story-src" id="mvSrc" hidden></p>'+
   '</div>'+
   '<div class="mv-group"><div class="mv-group-title">画面主题</div>'+
    '<div class="mv-chips" id="mvThemes">'+
     '<button class="mv-chip" type="button" data-v="auto">随故事</button>'+
     '<button class="mv-chip" type="button" data-v="ember">余烬 ember</button>'+
     '<button class="mv-chip" type="button" data-v="jade">青玉 jade</button>'+
     '<button class="mv-chip" type="button" data-v="gold">鎏金 gold</button>'+
    '</div></div>'+
   '<div class="mv-group"><div class="mv-group-title">配乐风格</div>'+
    '<div class="mv-chips" id="mvMusics">'+
     '<button class="mv-chip" type="button" data-v="auto">随故事</button>'+
     '<button class="mv-chip" type="button" data-v="war">战鼓 war</button>'+
     '<button class="mv-chip" type="button" data-v="poem">古风 poem</button>'+
     '<button class="mv-chip" type="button" data-v="silk">丝律 silk</button>'+
    '</div></div>'+
   '<div class="mv-compat" id="mvCompat" role="note" hidden></div>'+
   '<div class="mv-export">'+
    '<button class="mv-btn mv-btn-primary mv-btn-lg" type="button" id="mvGen">生成视频（免费预览版）</button>'+
    '<button class="mv-btn mv-btn-ghost mv-btn-gold" type="button" id="mvUnlock">解锁完整版 HD</button>'+
   '</div>'+
   '<p class="mv-fine" id="mvFine">预览版带水印、最长 12 秒；解锁完整版可导出无水印 1080×1920 全片。</p>'+
   '<div class="mv-prog" id="mvProg" hidden>'+
    '<div class="mv-prog-head"><span id="mvProgTxt" aria-live="polite">正在逐帧生成… 0%</span><span class="mv-eta" id="mvEta"></span></div>'+
    '<div class="mv-prog-bar"><i id="mvProgBar"></i></div>'+
    '<div class="mv-prog-foot"><span class="mv-fine">生成期间请让本页保持在前台，不要锁屏。</span>'+
    '<button class="mv-btn mv-btn-ghost mv-btn-sm" type="button" id="mvAbort">中止生成</button></div>'+
   '</div>'+
   '<div class="mv-result" id="mvResult" hidden>'+
    '<video class="mv-video" id="mvVideo" controls playsinline></video>'+
    '<div class="mv-meta" id="mvMeta"></div>'+
    '<div class="mv-result-actions">'+
     '<button class="mv-btn mv-btn-primary mv-btn-sm" type="button" id="mvDl">下载视频</button>'+
     '<button class="mv-btn mv-btn-ghost mv-btn-sm" type="button" id="mvShare">系统分享</button>'+
     '<button class="mv-btn mv-btn-ghost mv-btn-sm" type="button" id="mvCopy">复制文案</button>'+
    '</div>'+
    '<p class="mv-fine" id="mvTip"></p>'+
   '</div>'+
   '<p class="mv-note" id="mvNote" role="status" aria-live="polite"></p>'+
  '</div>';
 /* 7. 打开 / 关闭 */
 function preStory(o){
  var br,cur;
  if(isStory(o.story))return o.story;
  if(o.figureId)return 0;
  br=w.MingshiVideoBridge;
  if(br&&typeof br.getCurrent==='function'){try{cur=br.getCurrent();if(isStory(cur))return cur;}catch(e){}}
  return 0;
 }
 function pickStory(o){
  var l=figList(),f,br,cur;
  o=o||{};
  if(isStory(o.story))return{story:o.story,src:'opts'};
  if(o.figureId){
   f=figGet(o.figureId);
   if(f)return{story:f,src:'figure'};
   if(l.length)return{story:figDefault(l),src:'figure'};
  }
  br=w.MingshiVideoBridge;
  if(br&&typeof br.getCurrent==='function'){try{cur=br.getCurrent();if(isStory(cur))return{story:cur,src:'bridge'};}catch(e){}}
  if(l.length)return{story:figDefault(l),src:'auto'};
  return 0;
 }
 function open(opts){
  opts=opts||{};
  if(S.root)return;
  if(typeof w.Promise!=='function'){toast('当前浏览器版本过旧，无法运行视频模块','error');return;}
  S.pend=(d.activeElement&&d.activeElement!==d.body)?d.activeElement:0;
  S.opts=opts;
  if(preStory(opts)||opts.figureId){go();return;}
  ensureDeps().then(function(){
   var picked;
   if(S.root)return;
   picked=pickStory(opts);
   if(!picked){S.pend=0;toast('先生成你的命盘，或从下方「古人的 K 线」挑一位','info');return;}
   S.pick=picked;
   go();
  });
 }
 function go(){
  if(S.root)return;
  S.last=S.pend;
  S.pend=0;
  shell();
  ensureDeps().then(function(dep){
   if(!S.root)return;
   if(dep&&dep.missing.length){
    var arr=[],i;
    for(i=0;i<dep.missing.length;i++)arr.push(dep.missing[i].u+'（'+dep.missing[i].l+'）');
    fail('视频模块加载失败','以下文件没能加载或没有正确初始化：'+arr.join('、')+'。',
     '可能是网络中断或站点刚更新。页面其他功能不受影响，可刷新重试，或先用「生成命势卡」保存图片。');
    return;
   }
   try{init();}catch(e){fail('短片初始化失败',errMsg(e),'可以关闭后重试；若仍然失败，请刷新页面。');}
  },function(e){if(S.root)fail('视频模块加载失败',errMsg(e),'请检查网络后刷新重试。');});
 }
 function askClose(){
  if(!S.root)return;
  if(S.rec){
   note('正在生成视频，完成后才能关闭；如需停止请点「中止生成」');
   toast('正在生成视频，先点「中止生成」才能关闭','info');
   if(S.els&&S.els.abort)focusTo(S.els.abort);
   return;
  }
  close();
 }
 function close(){
  var root=S.root,lf;
  if(!root)return;
  if(S.rec){try{if(S.ac)S.ac.abort();}catch(e){}S.rec=0;}
  if(S.abTimer){clearTimeout(S.abTimer);S.abTimer=0;}
  stopLoop();
  stopAudio();
  if(S.ctx){try{if(S.ctx.close&&S.ctx.state!=='closed')S.ctx.close();}catch(e){}S.ctx=0;}
  try{if(S.els&&S.els.video){S.els.video.pause();S.els.video.removeAttribute('src');S.els.video.load();}}catch(e){}
  revoke();
  if(S.rnd){try{if(S.rnd.dispose)S.rnd.dispose();}catch(e){}}
  S.rnd=S.rndWm=0;
  if(S.keyOn){d.removeEventListener('keydown',onKey,true);S.keyOn=0;}
  S.root=S.els=S.canvas=0;
  S.story=S.eff=S.sc=S.blob=S.meta=0;
  S.playing=S.busy=S.t=S.dur=S.ac=S.aborted=S.shown=S.pick=0;
  try{if(root.parentNode)root.parentNode.removeChild(root);}catch(e){}
  setInert(0);
  d.body.style.overflow=S.prevOv||'';
  S.prevOv='';
  lf=S.last;
  S.last=0;
  if(lf&&d.contains(lf))focusTo(lf);
 }
 function setInert(on){
  var i,n,kids,o;
  if(on){
   S.inerted=[];
   kids=d.querySelectorAll('body > *');
   for(i=0;i<kids.length;i++){
    n=kids[i];
    if(n===S.root||/^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE|META)$/.test(n.tagName))continue;
    S.inerted.push({el:n,inert:n.hasAttribute('inert'),aria:n.getAttribute('aria-hidden')});
    try{n.setAttribute('inert','');n.setAttribute('aria-hidden','true');}catch(e){}
   }
   S.prevOv=d.body.style.overflow||'';
   d.body.style.overflow='hidden';
  }else{
   for(i=0;i<S.inerted.length;i++){
    o=S.inerted[i];
    try{
     if(!o.inert)o.el.removeAttribute('inert');
     if(o.aria===null)o.el.removeAttribute('aria-hidden');else o.el.setAttribute('aria-hidden',o.aria);
    }catch(e){}
   }
   S.inerted=[];
  }
 }
 /* 8. 骨架 / 就绪态 / 失败态 */
 function shell(){
  var root=mk('div','mv-studio');
  root.id='mvStudio';
  root.setAttribute('role','dialog');
  root.setAttribute('aria-modal','true');
  root.setAttribute('aria-labelledby','mvTitle');
  root.setAttribute('tabindex','-1');
  root.innerHTML=SHELL;
  root.addEventListener('click',function(ev){
   var t=ev.target,hit;
   if(t&&t.nodeType!==1)t=t.parentElement;
   hit=(t&&t.closest)?t.closest('[data-mv-close]'):null;
   if(hit&&root.contains(hit)){ev.preventDefault();askClose();}
  },false);
  d.body.appendChild(root);
  S.root=root;
  setInert(1);
  if(!S.keyOn){d.addEventListener('keydown',onKey,true);S.keyOn=1;}
  focusTo(root);
 }
 function ready(){
  var body=q('mvBody'),m={},ns,k,i,st=S.story||{},era=[],src;
  if(!body)return;
  body.innerHTML=READY;
  ns=S.root.querySelectorAll('[id^="mv"]');
  for(i=0;i<ns.length;i++){k=ns[i].id.slice(2);m[k.charAt(0).toLowerCase()+k.slice(1)]=ns[i];}
  S.els=m;
  S.canvas=m.canvas;
  if(st.era)era.push(String(st.era));
  if(st.title)era.push(String(st.title));
  if(st.years&&st.years.start&&st.years.end)era.push(st.years.start+'–'+st.years.end);
  m.era.textContent=era.join(' · ')||'人生 K 线';
  m.name.textContent=String(st.name||'我的命盘');
  m.hook.textContent=String(st.hook||st.caption||'把一生做成一根 K 线');
  src=st.source?String(st.source):(st.kind==='user'
   ?'内容来自你刚才的排盘结果：把已生成的推演讲成一个故事，不构成预测或建议。':'史实为骨，演绎为形。');
  m.src.textContent=src;
  m.src.hidden=!src;
  sync();
 }
 function fail(title,text,hint){
  var body=q('mvBody'),ns;
  if(!body)return;
  S.els=0;
  S.canvas=0;
  body.innerHTML=
   '<div class="mv-fallback" role="alert"><div class="mv-fallback-badge" aria-hidden="true">!</div>'+
   '<h3 class="mv-fallback-title"></h3><p class="mv-fallback-text"></p><p class="mv-fine"></p>'+
   '<div class="mv-fallback-actions"><button class="mv-btn mv-btn-primary" type="button" data-mv-close="1">关闭</button></div></div>';
  ns=body.querySelectorAll('.mv-fallback-title,.mv-fallback-text,.mv-fine');
  ns[0].textContent=String(title||'出错了');
  ns[1].textContent=String(text||'');
  ns[2].textContent=String(hint||'');
  focusTo(body.querySelector('.mv-fallback-actions .mv-btn'));
 }
 function init(){
  var picked=S.pick||pickStory(S.opts||{}),warn;
  S.pick=0;
  if(!picked){
   close();
   toast('先生成你的命盘，或从下方「古人的 K 线」挑一位','info');
   return;
  }
  S.story=picked.story;
  S.src=picked.src;
  S.theme=norm(picked.story.theme,THEMES);
  S.music=norm(picked.story.music,MUSICS);
  ready();
  wire();
  refreshPay(1);
  try{rebuild(1);}catch(e){fail('短片预览初始化失败','画面渲染没有成功启动：'+errMsg(e),'可以关闭后重试；若仍然失败，请刷新页面。');return;}
  warn=(S.dep&&S.dep.warn)||[];
  if(warn.length)applyWarn(warn);
  if(S.src==='auto')note('还没找到你的命盘，先载入古人模板：'+String(S.story.name||'')+'。生成自己的命盘后这里会换成你的故事。');
  focusTo(S.els.play||S.root);
 }
 function applyWarn(warn){
  var labels=[],i,g,e=S.els;
  for(i=0;i<warn.length;i++){
   g=warn[i].g;
   labels.push(warn[i].l);
   if(g==='MingshiVideoMusic'){e.audio.disabled=true;e.audio.textContent='配乐模块不可用';e.audio.title='配乐模块加载失败';}
   if(g==='MingshiPay')e.unlock.title='解锁模块加载失败';
  }
  if(labels.length)note('部分可选模块未加载（'+labels.join('、')+'），基础功能仍可用。');
 }
 function sync(){
  var e=S.els,i,ns;
  if(!e)return;
  ns=e.themes.querySelectorAll('[data-v]');
  for(i=0;i<ns.length;i++)ns[i].setAttribute('aria-pressed',ns[i].getAttribute('data-v')===S.theme?'true':'false');
  ns=e.musics.querySelectorAll('[data-v]');
  for(i=0;i<ns.length;i++)ns[i].setAttribute('aria-pressed',ns[i].getAttribute('data-v')===S.music?'true':'false');
 }
 function wire(){
  var e=S.els;
  e.play.addEventListener('click',togglePlay,false);
  e.audio.addEventListener('click',toggleAudio,false);
  e.gen.addEventListener('click',startExport,false);
  e.unlock.addEventListener('click',openPay,false);
  e.abort.addEventListener('click',abortExport,false);
  e.dl.addEventListener('click',doDownload,false);
  e.share.addEventListener('click',doShare,false);
  e.copy.addEventListener('click',doCopy,false);
  e.themes.addEventListener('click',onChip,false);
  e.musics.addEventListener('click',onChip,false);
 }
 function onChip(ev){
  var t=ev.target,hit,v,box,kind;
  if(t&&t.nodeType!==1)t=t.parentElement;
  hit=(t&&t.closest)?t.closest('[data-v]'):0;
  if(!hit)return;
  box=hit.parentNode;
  if(box!==S.els.themes&&box!==S.els.musics)return;
  v=hit.getAttribute('data-v');
  kind=box===S.els.themes?'theme':'music';
  if(kind==='theme'){
   if(!THEMES[v]||v===S.theme)return;
   S.theme=v;
  }else{
   if(!MUSICS[v]||v===S.music)return;
   S.music=v;
   stopAudio();
  }
  sync();
  try{rebuild(0);note('');}catch(e){bad('切换失败：'+errMsg(e));}
 }
 /* 9. 渲染器 / 脚本 / 预览播放 */
 function renderer(){
  var R=w.MingshiVideoRenderer,wm=watermark(),c;
  if(!R||typeof R.create!=='function')throw new Error('画面渲染模块未加载');
  if(S.rnd&&S.rndWm===wm)return S.rnd;
  if(S.rnd){try{if(S.rnd.dispose)S.rnd.dispose();}catch(e){}S.rnd=0;}
  c=S.canvas;
  if(!c)throw new Error('预览画布不存在');
  c.width=1080;
  c.height=1920;
  S.rnd=R.create(c,{w:1080,h:1920,watermark:wm,reduced:reduced()});
  S.rndWm=wm;
  if(!S.rnd||typeof S.rnd.drawAt!=='function')throw new Error('画面渲染模块返回了无效的渲染器');
  return S.rnd;
 }
 function rebuild(reset){
  var Script=w.MingshiVideoScript,st,sc,r,total;
  if(!Script||typeof Script.build!=='function')throw new Error('脚本模块未加载');
  st=cloneStory(S.story);
  st.theme=S.theme;
  st.music=S.music;
  sc=Script.build(st,{theme:S.theme,music:S.music});
  if(!isObj(sc)||!sc.scenes)throw new Error('脚本模块没有返回分镜');
  S.eff=st;
  S.sc=sc;
  r=renderer();
  try{r.setStory(st,sc,{watermark:S.rndWm,reduced:reduced()});}catch(e){r.setStory(st,sc);}
  total=num(sc.total,0);
  if(!(total>0))total=28;
  S.dur=num(r.duration,0)>0?num(r.duration,total):total;
  if(!(S.dur>0))S.dur=total;
  if(reset)S.t=0;
  if(!(S.t>=0)||S.t>S.dur)S.t=0;
  draw(S.t);
  if(S.els)S.els.spec.textContent='时长 '+Math.round(num(sc.total,S.dur))+'s · 1080×1920 · '+FPS+'fps';
 }
 function draw(t){
  t=Math.max(0,Math.min(num(t,0),S.dur||1));
  S.t=t;
  try{if(S.rnd&&S.rnd.drawAt)S.rnd.drawAt(t);}catch(e){}
  if(S.els){
   var total=S.dur>0?S.dur:1;
   S.els.clock.textContent=clock(S.t)+' / '+clock(total);
   S.els.bar.style.width=(Math.max(0,Math.min(100,(S.t/total)*100))).toFixed(1)+'%';
  }
 }
 function togglePlay(){if(S.playing)pause();else play();}
 function play(){
  if(S.playing||S.rec||S.busy||!S.rnd)return;
  S.playing=1;
  S.from=(S.t>=S.dur-0.06)?0:S.t;
  S.p0=0;
  if(!S.from)S.t=0;
  playBtn();
  S.raf=raf(tick);
 }
 function pause(){S.playing=0;if(S.raf){craf(S.raf);S.raf=0;}playBtn();}
 function stopLoop(){S.playing=0;if(S.raf){craf(S.raf);S.raf=0;}}
 function raf(fn){
  if(w.requestAnimationFrame){try{return w.requestAnimationFrame(fn);}catch(e){}}
  return setTimeout(function(){fn(nowMs());},33);
 }
 function craf(id){
  try{if(w.cancelAnimationFrame)w.cancelAnimationFrame(id);}catch(e){}
  try{clearTimeout(id);}catch(e2){}
 }
 function tick(now){
  var total,t;
  if(!S.playing||!S.rnd)return;
  if(typeof now!=='number')now=nowMs();
  if(!S.p0)S.p0=now;
  total=S.dur>0?S.dur:1;
  t=S.from+(now-S.p0)/1000;
  if(t>=total){S.from=0;S.p0=now;t=0;}
  draw(t);
  S.raf=raf(tick);
 }
 function playBtn(){
  if(!S.els)return;
  S.els.play.textContent=S.playing?'暂停预览':'播放预览';
  S.els.play.setAttribute('aria-pressed',S.playing?'true':'false');
 }
 /* 10. 试听配乐（AudioContext 只在点击回调里创建/恢复） */
 function style(){
  if(S.music!=='auto')return S.music;
  var m=S.story&&S.story.music;
  return(m==='war'||m==='poem'||m==='silk')?m:AUTO;
 }
 function audioBtn(on){
  if(!S.els)return;
  S.els.audio.textContent=on?'停止试听':'试听配乐';
  S.els.audio.setAttribute('aria-pressed',on?'true':'false');
 }
 function stopAudio(){
  var a=S.audio;
  if(S.aTimer){clearTimeout(S.aTimer);S.aTimer=0;}
  S.audio=0;
  if(a){
   try{if(a.stop)a.stop();}catch(e){}
   try{if(a.output&&a.output.disconnect)a.output.disconnect();}catch(e2){}
  }
  audioBtn(0);
 }
 function toggleAudio(){
  var M=w.MingshiVideoMusic,Ctx,c,inst,total;
  if(S.audio){stopAudio();return;}
  if(!M||typeof M.create!=='function'){note('配乐模块不可用，暂时无法试听（不影响预览与导出）。');return;}
  Ctx=w.AudioContext||w.webkitAudioContext;
  if(!Ctx){note('当前浏览器不支持音频合成，无法试听配乐。');return;}
  try{
   if(!S.ctx)S.ctx=new Ctx();
   c=S.ctx;
   if(c.state==='suspended'&&c.resume){try{c.resume();}catch(e){}}
   inst=M.create(style());
   if(!inst||typeof inst.start!=='function')throw new Error('配乐模块返回了无效实例');
   if(inst.output&&inst.output.connect){try{inst.output.connect(c.destination);}catch(e){}}
   inst.start(c,c.currentTime+0.06);
   S.audio=inst;
   audioBtn(1);
   total=num(S.sc&&S.sc.total,28);
   S.aTimer=setTimeout(function(){S.audio=0;try{if(inst.stop)inst.stop();}catch(e){}audioBtn(0);},Math.round((total+0.5)*1000));
  }catch(e){
   stopAudio();
   note('配乐启动失败：'+errMsg(e)+'（不影响预览与导出）');
  }
 }
 /* 11. 付费 / 兼容提示 */
 function refreshPay(force){
  var e=S.els,now,changed,st;
  if(!e)return;
  now=unlocked();
  changed=S.shown!==now;
  S.shown=now;
  if(!force&&changed&&S.rnd){try{rebuild(0);}catch(er){}}
  if(!S.busy)e.gen.textContent=now?'生成视频（完整版 1080×1920）':'生成视频（免费预览版）';
  st=payStatus();
  e.unlock.textContent=now?('已解锁 · '+expLabel(st)):'解锁完整版 HD';
  e.unlock.setAttribute('data-state',now?'unlocked':'locked');
  e.fine.textContent=now?'完整版：无水印、全片时长、1080×1920 高清；可下载或调起系统分享。':'预览版带水印、最长 12 秒；解锁完整版可导出无水印 1080×1920 全片。';
  compat();
 }
 function compat(){
  var e=S.els,sup;
  if(!e)return;
  sup=supported();
  if(sup.ok){
   e.compat.hidden=true;
   e.compat.textContent='';
   if(!S.busy)e.gen.disabled=false;
   return;
  }
  e.compat.hidden=false;
  e.compat.textContent='当前浏览器暂时无法导出视频：'+(sup.reason||'不支持 MediaRecorder 或画布录制')+'。仍可预览播放；保存图片请改用「生成命势卡」。';
  e.gen.disabled=true;
  e.gen.textContent='当前浏览器不支持导出视频';
 }
 function openPay(){
  var P=w.MingshiPay,before=unlocked();
  if(!P||typeof P.openPanel!=='function'){toast('解锁模块加载失败，请刷新页面后重试','error');return;}
  try{
   P.openPanel(function(){
    refreshPay(0);
    if(!before&&unlocked())toast('已解锁完整版，现在可以导出无水印全片了','success');
    if(S.els)focusTo(unlocked()?S.els.gen:S.els.unlock);
   });
  }catch(e){toast('解锁面板打开失败，请刷新页面后重试','error');}
 }
 /* 12. 导出 */
 function setBusy(b){
  var e=S.els,i,ns,lock;
  S.busy=b?1:0;
  if(!e)return;
  lock=[e.gen,e.unlock,e.play,e.audio,e.abort];
  for(i=0;i<lock.length;i++)if(lock[i])lock[i].disabled=lock[i]===e.abort?!b:!!b;
  ns=S.root.querySelectorAll('.mv-chip');
  for(i=0;i<ns.length;i++)ns[i].disabled=!!b;
  if(e.audio&&S.audio)e.audio.disabled=false;
  if(!b){
   refreshPay(1);
   playBtn();
  }else{
   e.play.textContent='生成中…';
   e.play.setAttribute('aria-pressed','false');
  }
 }
 function progress(r){
  var e=S.els,elapsed,eta;
  if(!e)return;
  r=Math.max(0,Math.min(1,isFinite(r)?r:0));
  e.progTxt.textContent='正在逐帧生成… '+Math.round(r*100)+'%';
  e.progBar.style.width=(r*100).toFixed(1)+'%';
  elapsed=(nowMs()-S.t0)/1000;
  if(r>0.03&&elapsed>0.25){eta=Math.max(0,elapsed/r-elapsed);eta=eta<=0.5?'即将完成':('约剩 '+Math.ceil(eta)+' 秒');}
  else eta='预计约 '+Math.ceil(S.recDur||FREE)+' 秒';
  e.eta.textContent=eta;
 }
 function musicArg(st){
  var M=w.MingshiVideoMusic,inst;
  if(M&&typeof M.create==='function'){
   try{inst=M.create(st);if(inst&&inst.output){if(!inst.style)inst.style=st;return inst;}}catch(e){}
  }
  return st;
 }
 function startExport(){
  var e=S.els,E=w.MingshiVideoExport,sup,full,total,dur,req,p;
  if(S.busy||S.rec||!e||!S.rnd||!S.sc){if(!S.rec)note('短片还没准备好，请稍候再试。');return;}
  if(!E||typeof E.record!=='function'){toast('导出模块不可用，无法生成视频','error');return;}
  sup=supported();
  if(!sup.ok){compat();note('当前浏览器无法导出视频：'+(sup.reason||'不支持录制')+'。可先用「生成命势卡」保存图片。');return;}
  pause();
  stopAudio();
  full=unlocked();
  total=num(S.sc.total,0);
  if(!(total>0))total=num(S.dur,FREE);
  dur=full?total:Math.min(FREE,total);
  if(!(dur>0))dur=FREE;
  S.aborted=0;
  S.rndWm=0;// 按当前授权状态重建渲染器（免费带水印 / 已解锁无水印）
  try{rebuild(1);}catch(er){bad('短片初始化失败：'+errMsg(er));return;}
  revoke();
  e.result.hidden=true;
  try{e.video.pause();e.video.removeAttribute('src');e.video.load();}catch(er){}
  S.blob=S.meta=0;
  S.rec=1;
  S.recDur=dur;
  S.t0=nowMs();
  S.full=full;
  S.ac=(typeof w.AbortController==='function')?new w.AbortController():0;
  e.prog.hidden=false;
  progress(0);
  setBusy(1);
  req={renderer:S.rnd,canvas:S.canvas,music:musicArg(style()),duration:dur,fps:FPS,onProgress:function(r){if(S.rec)progress(Number(r));}};
  if(S.ac)req.signal=S.ac.signal;
  try{p=E.record(req);}catch(err){recFail(err);return;}
  w.Promise.resolve(p).then(recDone,recFail);
 }
 function recDone(res){
  var aborted=S.aborted,blob,mime,ext,e;
  S.rec=0;
  S.ac=0;
  if(S.els)S.els.prog.hidden=true;
  setBusy(0);
  if(S.rnd)draw(S.t);
  if(aborted){S.aborted=0;note('已中止生成，没有保存任何文件。');return;}
  blob=res&&res.blob;
  if(!blob){bad('生成失败：没有拿到视频文件，请重试。');return;}
  revoke();
  try{S.url=w.URL.createObjectURL(blob);}catch(er){S.url='';}
  S.blob=blob;
  e=S.els;
  mime=String(res.mime||blob.type||'');
  ext=String(res.ext||extOf(mime)||'webm').replace(/^\./,'');
  S.meta={mime:mime,ext:ext,bytes:num(res.bytes,0)||num(blob.size,0),seconds:num(res.seconds,0)||S.recDur};
  S.fname=(S.full?'命势K线-人生短片-'+(String((S.story&&S.story.name)||'').replace(/[\\/:*?"<>|\s]+/g,'').slice(0,12)||'我的'):'命势K线-人生短片-免费版')+'.'+ext;
  if(S.url)e.video.setAttribute('src',S.url);
  e.result.hidden=false;
  e.meta.textContent=bytes(S.meta.bytes)+' · '+Math.round(S.meta.seconds)+' 秒 · '+(mime||('video/'+ext));
  e.tip.textContent=S.full
   ?'完整版：无水印 · 1080×1920 · 全片 '+Math.round(num(S.sc&&S.sc.total,S.meta.seconds))+' 秒。可下载或调起系统分享。'
   :'预览版带水印、最长 12 秒；解锁完整版可导出无水印 1080×1920 全片。';
  copyBtn(0,'复制文案');
  try{e.result.scrollIntoView({block:'nearest'});}catch(er){}
  focusTo(e.dl||e.result);
 }
 function recFail(err){
  var aborted=S.aborted||(err&&(err.name==='AbortError'||err.code===20));
  S.rec=0;
  S.ac=0;
  S.aborted=0;
  if(S.els)S.els.prog.hidden=true;
  setBusy(0);
  if(S.rnd)draw(S.t);
  if(aborted){note('已中止生成，没有保存任何文件。');return;}
  bad('生成失败：'+errMsg(err)+'。可以再试一次；若持续失败，请改用「生成命势卡」保存图片。');
 }
 function abortExport(){
  if(!S.rec)return;
  S.aborted=1;
  try{if(S.ac)S.ac.abort();}catch(e){}
  note('正在中止生成…');
  if(S.abTimer)clearTimeout(S.abTimer);
  S.abTimer=setTimeout(function(){
   S.abTimer=0;
   if(!S.rec)return;
   S.rec=0;// 导出模块没响应 signal：UI 先解锁，迟到的结果被忽略
   S.ac=0;
   if(S.els)S.els.prog.hidden=true;
   setBusy(0);
   note('已中止生成，没有保存任何文件。');
  },1500);
 }
 function revoke(){
  if(S.url){try{if(w.URL&&w.URL.revokeObjectURL)w.URL.revokeObjectURL(S.url);}catch(e){}S.url='';}
 }
 /* 13. 下载 / 系统分享 / 复制文案 */
 function doDownload(){
  var E=w.MingshiVideoExport;
  if(!S.blob){note('还没有生成视频，请先点「生成视频」');return;}
  if(!E||typeof E.download!=='function'){bad('导出模块缺少下载方法，请刷新页面后重试');return;}
  try{
   E.download(S.blob,S.fname);
   toast('已开始下载：'+S.fname,'success');
  }catch(e){bad('下载失败：'+errMsg(e));}
 }
 function caption(){
  var st=S.eff||S.story||{},cap=(S.sc&&S.sc.caption)||st.caption||'',tags=(S.sc&&S.sc.hashtags)||st.hashtags||[],out=[];
  if(cap)out.push(String(cap));
  if(tags&&tags.length)out.push(Array.prototype.join.call(tags,' '));
  return out.join(' ').replace(/\s+/g,' ').trim()||'把一生做成一根 K 线。';
 }
 function doShare(){
  var E=w.MingshiVideoExport,btn=S.els&&S.els.share,nm=String((S.story&&S.story.name)||'').trim(),p;
  if(!S.blob){note('还没有生成视频，请先点「生成视频」');return;}
  if(!E||typeof E.shareFile!=='function'){toast('当前环境不支持系统分享，请改用「下载视频」','info');return;}
  if(btn)btn.disabled=true;
  function done(r){
   if(btn)btn.disabled=false;
   if(r&&r.shared)toast('已调起系统分享','success');
   else if(r&&r.method==='download')toast('当前环境不能直接调起分享，已改为下载','info');
   else toast('分享未完成：'+((r&&r.reason)||'当前浏览器不支持系统分享'),'info');
  }
  try{
   p=E.shareFile(S.blob,S.fname,{title:'命势 K-LINE · '+(nm?nm+' 的':'')+'人生 K 线短片',text:caption()});
   if(p&&typeof p.then==='function')p.then(done,function(e){if(btn)btn.disabled=false;bad('分享失败：'+errMsg(e));});
   else done(p);
  }catch(e){if(btn)btn.disabled=false;bad('分享失败：'+errMsg(e));}
 }
 function clipboard(text,cb){
  try{
   if(w.navigator&&w.navigator.clipboard&&typeof w.navigator.clipboard.writeText==='function'){
    w.navigator.clipboard.writeText(text).then(function(){cb(1);},function(){cb(fallbackCopy(text));});
    return;
   }
  }catch(e){}
  cb(fallbackCopy(text));
 }
 function fallbackCopy(text){
  var host=S.root||d.body,ta=d.createElement('textarea'),ok=0;
  ta.value=text;
  ta.setAttribute('readonly','readonly');
  ta.setAttribute('aria-hidden','true');
  ta.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';
  host.appendChild(ta);
  try{
   ta.focus();
   ta.select();
   try{ta.setSelectionRange(0,text.length);}catch(e){}
   ok=!!(d.execCommand&&d.execCommand('copy'));
  }catch(e2){ok=0;}
  try{if(ta.parentNode)ta.parentNode.removeChild(ta);}catch(e3){}
  return ok;
 }
 function copyBtn(state,text){
  var b=S.els&&S.els.copy;
  if(!b)return;
  b.textContent=text;
  b.setAttribute('data-state',state);
  if(state)setTimeout(function(){if(b&&d.contains(b))copyBtn('','复制文案');},1800);
 }
 function doCopy(){
  var text=caption(),Share=w.MingshiVideoShare,r;
  function fin(ok){
   copyBtn(ok?'copied':'failed',ok?'已复制':'复制失败');
   if(ok)toast('文案已复制，可粘贴到抖音等平台发布','success');
   else{toast('复制失败，请手动选中文案复制','error');note('文案：'+text);}
  }
  if(Share&&typeof Share.copyCaption==='function'){
   try{r=Share.copyCaption(S.eff||S.story||{});}catch(e){r=undefined;}
   if(typeof r==='string'){clipboard(r||text,fin);return;}
   if(r&&typeof r.then==='function'){
    r.then(function(v){
     if(typeof v==='string'){clipboard(v||text,fin);return;}
     if(isObj(v)&&'ok'in v){fin(!!v.ok);return;}
     if(v===false){clipboard(text,fin);return;}
     fin(1);
    },function(){clipboard(text,fin);});
    return;
   }
   if(isObj(r)&&'ok'in r){fin(!!r.ok);return;}
   if(r===false){clipboard(text,fin);return;}
   fin(1);
   return;
  }
  clipboard(text,fin);
 }
 /* 14. 键盘：Esc 关闭 / Tab 焦点陷阱 */
 function focusables(){
  var all,out=[],i;
  if(!S.root)return out;
  all=S.root.querySelectorAll('button:not([disabled]),[tabindex]:not([tabindex="-1"])');
  for(i=0;i<all.length;i++)if(!all[i].hasAttribute('hidden')&&all[i].getClientRects().length)out.push(all[i]);
  return out;
 }
 /* 是否另有更上层的面板（如付费面板）开着：焦点被它拿走，或 body 下出现了可见的 dialog */
 function otherLayer(){
  var ae=d.activeElement,dl,i,n;
  if(ae&&ae!==d.body&&ae!==d.documentElement&&S.root&&!S.root.contains(ae))return 1;
  dl=d.querySelectorAll('[role="dialog"]');
  for(i=0;i<dl.length;i++){
   n=dl[i];
   if(n===S.root||S.root.contains(n))continue;
   if(!n.getClientRects().length)continue;
   if(/(^|\s)hidden(\s|$)/.test(n.className||''))continue;
   if(n.closest&&n.closest('[inert]'))continue;
   return 1;
  }
  return 0;
 }
 function onKey(ev){
  var k=ev.key,f,first,last,ae;
  if(!S.root)return;
  if(k==='Escape'||k==='Esc'){
   if(otherLayer())return;// 先让付费面板自己处理
   ev.preventDefault();
   ev.stopPropagation();
   askClose();
   return;
  }
  if(k==='Tab'){
   f=focusables();
   if(!f.length){ev.preventDefault();return;}
   first=f[0];
   last=f[f.length-1];
   ae=d.activeElement;
   if(!S.root.contains(ae)){ev.preventDefault();focusTo(ev.shiftKey?last:first);return;}
   if(ev.shiftKey&&(ae===first||ae===S.root)){ev.preventDefault();focusTo(last);return;}
   if(!ev.shiftKey&&ae===last){ev.preventDefault();focusTo(first);}
  }
 }
 /* 15. 事件委托 / 启动 */
 function onDocClick(ev){
  var t=ev.target,hit;
  if(t&&t.nodeType!==1)t=t.parentElement;
  if(!t||!t.closest)return;
  hit=t.closest('[data-video-figure]');
  if(hit){ev.preventDefault();open({figureId:hit.getAttribute('data-video-figure')});return;}
  if(t.closest('[data-video-open]')){ev.preventDefault();open();}
 }
 d.addEventListener('click',onDocClick,false);
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',function(){mount();},false);
 else mount();
 w.MingshiVideoStudio={version:1,open:open,close:close,mount:mount};
})(window,document);