// Generated from HUB/apps-script/Inbox.gs (LOOK_FIX). Do not edit here.
(function(){
var W=window,D=document,seen=new WeakMap(),Q=[],busy=0;
function P(c){var m=/rgba?\(([^)]+)\)/.exec(c||'');if(!m)return null;var p=m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat);return{r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
function O(t,b){var a=t.a;return{r:t.r*a+b.r*(1-a),g:t.g*a+b.g*(1-a),b:t.b*a+b.b*(1-a),a:1};}
function Lu(c){function f(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);}return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);}
function R(a,b){var x=Lu(a),y=Lu(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
function hsl(c){var r=c.r/255,g=c.g/255,b=c.b/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),h=0,s=0,l=(mx+mn)/2;if(mx!==mn){var d=mx-mn;s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h/=6;}return[h,s,l];}
function rgb(h,s,l){function k(p,q,t){if(t<0)t+=1;if(t>1)t-=1;return t<1/6?p+(q-p)*6*t:t<1/2?q:t<2/3?p+(q-p)*(2/3-t)*6:p;}if(!s){var v=l*255;return{r:v,g:v,b:v,a:1};}var q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;return{r:k(p,q,h+1/3)*255,g:k(p,q,h)*255,b:k(p,q,h-1/3)*255,a:1};}
function css(c){return'rgb('+Math.round(c.r)+','+Math.round(c.g)+','+Math.round(c.b)+')';}
// A scan reads every colour first and changes them all at the end: a change in the middle made the next read redo the
// whole page's styles, and a long list (People Care, 4,000+ items) froze the page for half a minute (Gage, Dec 20: tabs didn't tap).
var PEND=null;
function put(el,p,v){if(PEND){PEND.push([el,p,v]);return;}if(!el.hasAttribute('data-ezfx')){var o={};['color','background-color','opacity'].forEach(function(k){o[k]=[el.style.getPropertyValue(k),el.style.getPropertyPriority(k)];});el.setAttribute('data-ezfx',JSON.stringify(o));}el.style.setProperty(p,v,'important');}
function undo(el){var o={};try{o=JSON.parse(el.getAttribute('data-ezfx'));}catch(e){}['color','background-color','opacity'].forEach(function(k){var v=o[k];if(v&&v[0])el.style.setProperty(k,v[0],v[1]);else el.style.removeProperty(k);});el.removeAttribute('data-ezfx');}
// A class change (a tab or year switched on or off) can change the colours, so that element's old fixes come off first (Dec 11: 2026 stayed lit after tapping 2027).
function unfix(el){if(el.nodeType!==1)return;if(el.hasAttribute('data-ezfx'))undo(el);[].forEach.call(el.querySelectorAll('[data-ezfx]'),undo);if(el.parentElement&&el.parentElement.hasAttribute('data-ezfx'))undo(el.parentElement);}
function reset(){[].forEach.call(D.querySelectorAll('[data-ezfx]'),function(el){var o={};try{o=JSON.parse(el.getAttribute('data-ezfx'));}catch(e){}['color','background-color','opacity'].forEach(function(k){var v=o[k];if(v&&v[0])el.style.setProperty(k,v[0],v[1]);else el.style.removeProperty(k);});el.removeAttribute('data-ezfx');});}
function bgOf(el){var L=[],n=el,own=null;while(n&&n.nodeType===1){var cs=getComputedStyle(n);if(cs.backgroundImage&&cs.backgroundImage!=='none'&&!/^linear-gradient\(100deg/.test(cs.backgroundImage)&&!/^(HTML|BODY)$/.test(n.tagName))return null;var c=P(cs.backgroundColor);if(c&&c.a>0){if(!own)own=n;L.push(c);if(c.a>=1)break;}n=n.parentElement;}
  var base=W.__ezBase||{r:255,g:255,b:255,a:1},o=base;for(var i=L.length-1;i>=0;i--)o=O(L[i],o);return{c:o,own:own};}
function op(el){var o=1,n=el;while(n&&n.nodeType===1){o*=parseFloat(getComputedStyle(n).opacity||1);n=n.parentElement;}return o;}
function need(cs){var z=parseFloat(cs.fontSize),b=parseInt(cs.fontWeight,10)>=700;return(z>=24||(b&&z>=18.66))?3:4.5;}
function hasText(el){if(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))return true;for(var i=0;i<el.childNodes.length;i++){var n=el.childNodes[i];if(n.nodeType===3&&n.data.trim())return true;}return false;}
// A show/hide fade still running (a badge or toast mid fade-in): its opacity is not where it will settle, so check again when it ends.
function fading(el){var n=el;for(var k=0;k<8&&n&&n.nodeType===1;k++,n=n.parentElement){var a=n.getAnimations?n.getAnimations():[];for(var i=0;i<a.length;i++)if(a[i].playState==='running'&&/^(opacity|all)$/.test(a[i].transitionProperty||''))return a[i];}return null;}
function fades(n){var cs=getComputedStyle(n);return/(^|,\s*)(opacity|all)(\s*,|$)/.test(cs.transitionProperty)&&cs.transitionDuration.split(',').some(function(d){return parseFloat(d)>0;});}
function fix(el){
  if(!el.isConnected||/^(SCRIPT|STYLE|SVG|svg|OPTION|HTML|HEAD)$/.test(el.tagName)||el.closest('svg,[data-ezkeep]')||el.disabled)return;
  if(!hasText(el))return;var mv=fading(el);if(mv){mv.finished.then(function(){later(el);},function(){later(el);});return;}var cs=getComputedStyle(el);   // hidden tabs and menus are checked too, so they read well when they open
  var fg=P(cs.color);if(!fg)return;var B=bgOf(el);if(!B)return;var o=op(el);if(o<.12)return;
  var f=O({r:fg.r,g:fg.g,b:fg.b,a:fg.a*o},B.c),n=need(cs);if(R(f,B.c)>=n)return;
  var bh=hsl(B.c),fh=hsl(f),ow=B.own,os=ow?getComputedStyle(ow):null;
  // light text on a coloured button or badge: keep the text, deepen the colour behind it
  if(ow&&ow!==D.body&&ow!==D.documentElement&&bh[1]>.25&&bh[2]>.25&&bh[2]<.8&&Lu(f)>.6&&ow.contains(el)){
    for(var l=bh[2];l>.1;l-=.02){var nb=rgb(bh[0],bh[1],l);if(R(f,nb)>=n){put(ow,'background-color',css(nb));return;}}}
  var dark=Lu(B.c)<.25,best=null;
  var fa=fg.a*o;function ok(c){return R(O({r:c.r,g:c.g,b:c.b,a:fa},B.c),B.c)>=n+.1;}
  for(var i=1;i<=50;i++){var l2=dark?Math.min(1,fh[2]+i*.02):Math.max(0,fh[2]-i*.02);var c=rgb(fh[0],fh[1],l2);if(ok(c)){best=c;break;}}
  if(!best){best=dark?{r:236,g:235,b:232,a:1}:{r:47,g:49,b:51,a:1};
    // faded on purpose (a past day, a muted row): still readable, so lift the fade where it sits
    if(!ok(best)){var n2=el;for(var k=0;k<4&&n2&&n2!==D.body;k++,n2=n2.parentElement)if(parseFloat(getComputedStyle(n2).opacity)<1&&!fades(n2))put(n2,'opacity','1');}}
  put(el,'color',css(best));
}
function scan(root){var a=(root.nodeType===1?[root]:[]).concat([].slice.call((root.querySelectorAll?root:D).querySelectorAll('*'))),w;PEND=[];try{for(var i=0;i<a.length;i++){try{fix(a[i]);}catch(e){}}}finally{w=PEND;PEND=null;}for(var j=0;j<w.length;j++){try{put(w[j][0],w[j][1],w[j][2]);}catch(e){}}}
// Each waiting element is checked once: a part already inside another waiting part is skipped (a page that changed the class
// on hundreds of cards queued their shared parent hundreds of times, and each time all 4,000 items were checked again).
function later(n){Q.push(n);if(busy)return;busy=1;setTimeout(function(){busy=0;var q=Q;Q=[];var S=new Set();q.forEach(function(x){if(x&&x.isConnected)S.add(x);});
  S.forEach(function(x){for(var p=x.parentElement;p;p=p.parentElement)if(S.has(p))return;scan(x);});},120);}
function start(){scan(D.body);new MutationObserver(function(ms){ms.forEach(function(m){if(m.type==='childList')[].forEach.call(m.addedNodes,function(x){if(x.nodeType===1)later(x);else if(x.parentElement)later(x.parentElement);});else if(m.target.nodeType===1){if(m.type==='attributes'&&m.attributeName==='class'){if(m.oldValue===m.target.getAttribute('class'))return;unfix(m.target);if(m.target.parentElement)later(m.target.parentElement);}later(m.target);}else if(m.target.parentElement)later(m.target.parentElement);});}).observe(D.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeOldValue:true,attributeFilter:['class','hidden','open']});}
W.__ezLegible=scan;W.__ezLegibleRedo=function(base){W.__ezBase=base||null;reset();scan(D.body);};
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start);else start();
})();
