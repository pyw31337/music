/* 액자모드: 미니플레이어·플레이바·가사, 음악 정보 먼저, 작품 정보 옵션 */
(function(){
'use strict';
var $=function(s){return document.querySelector(s)};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var artOn=false;try{artOn=localStorage.getItem('letsmusic.frameArtInfo')==='1'}catch(e){}
var style=document.createElement('style');
style.textContent=[
'.frame.idle .bottombar{opacity:1!important;pointer-events:auto!important}',
'.bottombar{flex-wrap:wrap;row-gap:6px}',
'.fp-info{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 220px;order:1}',
'.fp-info img{width:44px;height:44px;border-radius:8px;object-fit:cover}.fp-info img[hidden]{display:none}',
'.fp-meta{min-width:0}.fp-title{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'.fp-artist{opacity:.75;font-size:.85em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'.bottombar .transport{order:2}.fp-time{order:3;font-variant-numeric:tabular-nums;opacity:.85}',
'.fp-seek{order:0;flex:1 1 100%;width:100%;accent-color:var(--accent,#c9a86a);cursor:pointer}',
'.fp-lyrics{position:fixed;left:18px;bottom:204px;z-index:40;max-width:min(520px,86vw);padding:14px 16px;border-radius:16px;background:rgba(10,10,14,.55);backdrop-filter:blur(10px);color:#fff;line-height:1.55}',
'.fp-lyrics:empty{display:none}.fp-lyrics h3{margin:0 0 6px;font-size:.8em;letter-spacing:.12em;opacity:.7}',
'.fp-cur{font-size:1.15em;font-weight:700}.fp-next{opacity:.65;margin-top:4px}.fp-ko{opacity:.8;font-size:.92em;margin-top:4px}',
'body.fp-art-off .caption{display:none!important}',
'.sheetBody{display:flex;flex-direction:column}.sheetBody dl{order:1}.sheetBody p{order:2}',
'@media(max-width:640px){.fp-lyrics{bottom:236px;left:10px;right:10px}}',
'body:not(.frame-running) .fp-lyrics{display:none!important}'
].join('\n');document.head.appendChild(style);
function applyArt(){document.body.classList.toggle('fp-art-off',!artOn);var b=$('#fpArtBtn');if(b)b.setAttribute('aria-pressed',artOn?'true':'false');var c=$('#fpArtChk');if(c)c.checked=artOn;try{localStorage.setItem('letsmusic.frameArtInfo',artOn?'1':'0')}catch(e){}}
var lyricsMap=null,lyricsLoading=null;
function loadLyrics(){if(lyricsMap)return Promise.resolve(lyricsMap);if(lyricsLoading)return lyricsLoading;
 lyricsLoading=fetch('data/lyrics.json.gz').then(function(r){if(!r.ok)throw 0;return r.body.pipeThrough(new DecompressionStream('gzip'))}).then(function(s){return new Response(s).text()}).then(function(t){lyricsMap=JSON.parse(t).tracks||{};return lyricsMap}).catch(function(){lyricsMap={};return lyricsMap});return lyricsLoading}
function parseSynced(s){return String(s||'').split(/\n/).map(function(l){var m=l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)$/);return m?{t:+m[1]*60+ +m[2],x:m[3]}:null}).filter(Boolean)}
var curLines=[],curSynced=[],curKo=[];
function setLyrics(t){
 curLines=[];curSynced=[];curKo=[];
 if(t&&t.lyrics){curLines=t.lyrics.lines||[];curKo=t.lyrics.ko||[]}
 var box=$('#fpLyrics');if(!box)return;
 var render=function(){
  if(curSynced.length){box.hidden=false;box.innerHTML='<h3>가사</h3><div class="fp-cur"></div><div class="fp-next"></div>';tick();return}
  if(curLines.length){box.hidden=false;box.innerHTML='<h3>가사</h3><div class="fp-cur">'+esc(curLines[0])+'</div>'+(curLines[1]?'<div class="fp-next">'+esc(curLines[1])+'</div>':'')+(curKo[0]?'<div class="fp-ko">'+esc(curKo[0])+'</div>':'');return}
  box.hidden=true;box.innerHTML='';
 };
 render();
 if(t&&!curLines.length){loadLyrics().then(function(map){var e=map[t.id];if(!e)return;curSynced=parseSynced(e.synced);curLines=e.plain?String(e.plain).split(/\n/).filter(Boolean):curSynced.map(function(l){return l.x});render()})}
}
function fmt(s){s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function tick(){
 var P=window.LM&&LM.player;if(!P||!P.audio)return;var a=P.audio;
 var seek=$('#fpSeek'),time=$('#fpTime');
 if(seek&&document.activeElement!==seek&&a.duration)seek.value=Math.round(a.currentTime/a.duration*1000);
 if(time)time.textContent=fmt(a.currentTime)+' / '+fmt(a.duration);
 if(curSynced.length){var i=0;for(var k=0;k<curSynced.length;k++){if(curSynced[k].t<=a.currentTime)i=k;else break}
  var c=$('#fpLyrics .fp-cur'),n=$('#fpLyrics .fp-next');
  if(c)c.textContent=curSynced[i].x;if(n)n.textContent=curSynced[i+1]?curSynced[i+1].x:'';}
 else if(curLines.length>2&&a.duration){var j=Math.min(curLines.length-1,Math.floor(a.currentTime/a.duration*curLines.length));
  var c2=$('#fpLyrics .fp-cur'),n2=$('#fpLyrics .fp-next');
  if(c2)c2.textContent=curLines[j];if(n2)n2.textContent=curLines[j+1]||'';}
}
function refresh(){
 var P=window.LM&&LM.player,t=P&&P.current;if(!t)return;
 var ti=$('#fpTitle'),ar=$('#fpArtist'),im=$('#fpCover');
 if(ti)ti.textContent=t.title||'';if(ar)ar.textContent=t.artist||'';
 if(im){var src=t.img||t.cover||'';im.hidden=!src;if(src)im.src=src;}
 setLyrics(t);tick();
}
function build(){
 var bar=$('.bottombar');if(!bar||$('#fpSeek'))return;
 var seek=document.createElement('input');seek.type='range';seek.setAttribute('data-lds-native','');seek.id='fpSeek';seek.className='fp-seek';seek.min=0;seek.max=1000;seek.value=0;seek.setAttribute('aria-label','재생 위치');
 seek.addEventListener('input',function(){var P=window.LM&&LM.player;if(P&&P.audio&&P.audio.duration)P.audio.currentTime=seek.value/1000*P.audio.duration});
 var info=document.createElement('div');info.className='fp-info';
 info.innerHTML='<img id="fpCover" hidden onerror="this.hidden=true" data-lds-blur alt=""><div class="fp-meta"><div class="fp-title" id="fpTitle"></div><div class="fp-artist" id="fpArtist"></div></div>';
 var time=document.createElement('span');time.id='fpTime';time.className='fp-time';time.textContent='0:00 / 0:00';
 bar.insertBefore(seek,bar.firstChild);bar.insertBefore(info,bar.children[1]||null);bar.appendChild(time);
 var box=document.createElement('section');box.id='fpLyrics';box.className='fp-lyrics';box.setAttribute('aria-label','가사');document.body.appendChild(box);
 var top=$('.topbar');
 if(top&&!$('#fpArtBtn')){var b=document.createElement('button');b.id='fpArtBtn';b.type='button';b.className='tbtn';b.textContent='작품 정보';b.title='배경 작품 정보 켜기/끄기';
  b.addEventListener('click',function(){artOn=!artOn;applyArt()});
  var sheet=$('#btnSheet');if(sheet)top.insertBefore(b,sheet);else top.appendChild(b);}
 var pop=$('#settingsPop');
 if(pop&&!$('#fpArtChk')){var row=document.createElement('label');row.className='setRow';
  row.innerHTML='<span>작품 정보 표시</span><input type="checkbox" id="fpArtChk">';
  row.querySelector('input').addEventListener('change',function(e){artOn=e.target.checked;applyArt()});pop.appendChild(row);}
 /* 음악 정보를 먼저: 파동 테마에서 가사 카드를 해설보다 앞에 */
 var cards=document.querySelectorAll('.waveCards .wcard');
 if(cards.length>1){var parent=cards[0].parentNode;for(var i=0;i<cards.length;i++){if(/가사/.test(cards[i].textContent)){parent.insertBefore(cards[i],parent.firstChild);break}}}
 applyArt();refresh();
 var P=window.LM&&LM.player;
 if(P&&P.audio){P.audio.addEventListener('timeupdate',tick);P.audio.addEventListener('loadedmetadata',tick)}
 if(P&&P.on){P.on('track',refresh);P.on('play',refresh);P.on('pause',tick)}
 setInterval(function(){var P2=window.LM&&LM.player;if(P2&&P2.current&&$('#fpTitle')&&$('#fpTitle').textContent!==P2.current.title)refresh();tick()},1000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
})();
