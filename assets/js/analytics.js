/*! 命势 K-LINE analytics.js v1.0.0 | 同意后加载的统计；配置与接入见 docs/OPS-FREE.md | 未配置/未同意/DNT/file:=零请求，只发路径与事件名 */
(function(){
'use strict';
var W=window,D=document,N=navigator,K='mingshi.consent',F=0,g=0,ld=0,ac=0,v=0,e=0,pr='none',r='init',E=null,A=null,q=null;
if(W.MingshiAnalytics)return;
function T(x){return x==null?'':String(x).trim()}
function ph(x){x=T(x).replace(/^[a-z]+:\/\//,'');return!x||/your|xxx|example|placeholder|^xx|^demo|^test|^none|__/i.test(x)}
function raw(){try{return JSON.parse(localStorage.getItem(K)).analytics===true}catch(x){return null}}
function cs(){return F?F>0:raw()}
function dn(){return N.doNotTrack==1||W.doNotTrack==1}
function cl(i){try{var u=new URL(T(i)||location.href,location.href),k=u.search.split('&').filter(v=>/^\??(utm_\w+|ref|from|share)=/.test(v)).join('&').replace(/^[?&]+/,'');return((u.pathname+(k?'?'+k:'')+u.hash).replace(/[^\w\/.?~#&=%+-]/g,'')).slice(0,140)||'/'}catch(x){return'/'}}
function rs(c){
var p=T(c.provider).toLowerCase(),st=T(c.site).replace(/\/+$/,''),dm=T(c.domain),sr=T(c.src),su=/^https?:\/\//i.test(st),js=/\.js(\?|$)/i.test(sr)&&!ph(sr),k,ub,ad=null,ep;
if(p=='goatcounter'){if(st&&!ph(st))ep=su?st.replace(/\/count$/,'')+'/count':'https://'+st.split(/[.\/?#]/)[0]+'.goatcounter.com/count';if(ep)ad={n:p,s:js?sr:'https://gc.zgo.at/count.js',a:{'data-goatcounter':ep}}}
else if(p=='umami'){k=dm;ub=su?st:(js?'':/^https?:\/\//i.test(sr)?sr:'');if((js||!ph(ub))&&!ph(k))ad={n:p,s:js?sr:ub+'/script.js',a:{'data-website-id':k,'data-auto-track':'false'}}}
else if(p=='plausible'){k=dm||(su?'':st);if(!ph(k))ad={n:p,s:js?sr:(su?st:'https://plausible.io')+'/js/script.js',a:{'data-domain':k},o:1}}
else if(p=='baidu'){k=(st||dm).split('?').pop().replace(/[^\w-]/g,'');if(k.length>7&&!ph(k))ad={n:p,s:'https://hm.baidu.com/hm.js?'+k,o:1}}
return ad}
function go(k,t){
if(!ac||!A)return false;
var m=A.n[0];
try{
if(k){t=T(t).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);if(!t)return false;
if(m=='g')goatcounter.count({path:t,title:t,event:true});else if(m=='u')umami.track(t);else if(m=='p')plausible(t);else return false;e++;return true}
if(m=='g')goatcounter.count({path:t,title:D.title});else if(m=='u')umami.track(o=>({...o,url:t}));else if(m=='p')plausible('pageview',{u:location.origin+t});else _hmt.push(['_trackPageview',t]);
v++;return true
}catch(x){return false}}
function en(n){return go(1,n)}
function inj(ad){
try{
g=1;r='loading';A=ad;
var n=ad.n,s=D.createElement('script'),k;
if(n=='goatcounter')(W.goatcounter=W.goatcounter||{}).no_onload=1;else if(n=='baidu')W._hmt=W._hmt||[];
s.async=s.defer=1;s.src=ad.s;s.setAttribute('data-mingshi',n);
for(k in ad.a)s.setAttribute(k,ad.a[k]);
s.onload=ok;s.onerror=function(){g=0;r='error'};
E=s;(D.head||D.documentElement).appendChild(s);return true
}catch(x){g=0;r='error';return false}}
function ok(){g=0;ld=ac=1;r='ok';var c=cl(''),w=q;q=null;if(A.o){v++;if(w&&w!=c)go(0,w)}else go(0,w||c)}
function ev(){
if(E)return!!(ld||g);
var c=W.MINGSHI_ANALYTICS,ad=null,pt=location.protocol;
if(!c||typeof c!='object')c=null;
pr=c&&c.provider?String(c.provider).toLowerCase():'none';
if(dn()){r='dnt';return false}
if(!/^https?:$/.test(pt)){r=pt=='file:'?'file':'proto';return false}
if(c)try{ad=rs(c)}catch(x){}
if(!ad){r='unconfigured';return false}
if(cs()!==true){r='no-consent';return false}
return inj(ad)}
function oc(x){
var d=x&&x.detail,a=d&&typeof d=='object'&&'analytics' in d?d.analytics===true:raw();
if(a===true){F=1;if(ld){ac=1;r='ok'}ev()}
else if(a===false){F=-1;ac=0;q=null;if(ld)r='revoked';else if(r=='loading')r='no-consent'}}
function load(){return ld?!!ac:E?!!g:ev()}
function pv(i){var t=cl(i);if(ac)return go(0,t);if(ld&&r=='revoked')return false;q=t;if(!g&&!E)ev();return!!g}
function state(){return{provider:pr,loaded:!!ld,active:!!ac,reason:r,consent:cs(),pageviews:v,events:e}}
W.MingshiAnalytics={pageview:pv,event:en,load:load,state:state};
try{W.addEventListener('mingshi:consent',oc)}catch(x){}
ev();setTimeout(ev,0);
})();
