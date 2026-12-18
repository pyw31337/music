/* 매거진 확장: 카탈로그에서 주제별 읽을거리를 더 만든다 */
(function(){
'use strict';
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var TOPICS=[
 {id:'lyrics-room',cat:'가사',letter:'가',title:'가사가 있는 방 — 노래를 읽으며 듣기',dek:'가사가 수집된 곡들을 모아, 한 줄씩 따라 읽는 청취법을 제안합니다.',body:'가사는 곡의 두 번째 악보입니다. 후렴만 흥얼거리던 노래도 가사를 눈으로 따라가면 이야기의 결이 달라집니다. 액자모드에서는 재생 위치에 맞춰 현재 가사 줄이 표시되니, 큰 화면에 띄워 두고 천천히 읽어 보세요. 이 선반의 곡들은 가사 수집이 완료된 곡들로, 매일 새 곡이 더해집니다.',pick:function(t){return !!(t.lyrics&&(t.lyrics.lines||[]).length)}},
 {id:'old78',cat:'옛노래',letter:'옛',title:'78회전의 시간 — 1940년대 이전 녹음 깊이 듣기',dek:'잡음 너머로 들리는 연주의 호흡, 옛 녹음만의 질감을 읽습니다.',body:'78회전 음반의 녹음은 한 면에 3분 남짓, 연주자는 그 짧은 시간에 모든 것을 담아야 했습니다. 그래서 옛 녹음은 밀도가 높고 솔직합니다. 잡음을 결함이 아니라 시대의 공기라고 생각하면, 노래 뒤의 방과 거리까지 들리기 시작합니다.',pick:function(t){return t.year&&t.year<1950}},
 {id:'gugak-instruments',cat:'국악',letter:'국',title:'국악 악기 지도 — 가야금에서 대금까지',dek:'악기 이름을 알면 국악이 훨씬 가까워집니다.',body:'가야금의 뜯는 소리, 거문고의 묵직한 술대, 대금의 숨결, 해금의 울음 같은 활. 국악은 악기마다 사람의 목소리를 닮은 구석이 있습니다. 이 선반에서는 악기별 대표 녹음을 모아 두었으니, 제목에 악기 이름이 보이면 그 소리만 따라가며 들어 보세요.',pick:function(t){return /국악|가야금|거문고|대금|해금|아쟁|판소리|민요/.test((t.genreKo||'')+(t.titleKo||'')+(t.title||''))}},
 {id:'night-piano',cat:'밤',letter:'밤',title:'밤의 피아노 — 조명을 낮추고 듣는 독주',dek:'하루의 끝, 피아노 한 대로 충분한 시간.',body:'피아노 독주는 밤에 가장 잘 어울립니다. 건반의 타격과 페달의 잔향 사이, 침묵까지 음악이 되기 때문입니다. 볼륨을 평소보다 조금 낮추고, 곡과 곡 사이의 여백까지 함께 들어 보세요.',pick:function(t){return /피아노|piano/i.test((t.genreKo||'')+(t.title||''))}},
 {id:'focus-work',cat:'집중',letter:'집',title:'작업실의 배경 — 집중을 돕는 반복과 흐름',dek:'가사 없는 흐름이 생각을 정리합니다.',body:'집중이 필요할 때는 예측 가능한 반복이 좋습니다. 일정한 박, 좁은 음역, 갑작스러운 변화가 적은 곡들이 작업의 리듬을 해치지 않으면서 방의 공기를 바꿉니다. 25분 집중과 5분 휴식, 곡 단위로 시간을 나눠 보세요.',pick:function(t){return /앰비언트|ambient|로파이|lo-fi|미니멀|minimal/i.test((t.genreKo||'')+(t.title||''))}},
 {id:'rainy-day',cat:'계절',letter:'비',title:'비 오는 날의 선반 — 창밖 소리와 겹치는 음악',dek:'빗소리와 잘 어울리는 느린 곡들.',body:'비 오는 날에는 템포가 느리고 잔향이 긴 음악이 창밖 소리와 자연스럽게 겹칩니다. 재즈의 브러시, 현악의 긴 호흡, 낮은 피아노 음이 빗방울과 같은 속도로 떨어집니다.',pick:function(t){return (t.moods||[]).some(function(m){return /비|차분|잔잔|쓸쓸/.test(m)})}},
 {id:'choral',cat:'성악',letter:'합',title:'목소리가 모일 때 — 합창과 성악의 힘',dek:'한 사람의 노래와 여럿의 노래는 다른 악기입니다.',body:'합창은 숨을 맞추는 음악입니다. 수십 개의 목소리가 한 모음에 모일 때 생기는 배음은 어떤 악기로도 만들 수 없습니다. 가사의 언어는 몰라도, 모음의 색이 바뀌는 순간을 따라가면 곡의 구조가 보입니다.',pick:function(t){return /합창|성악|오페라|아리아|choral|opera|aria/i.test((t.genreKo||'')+(t.title||''))}},
 {id:'waltz-dance',cat:'춤곡',letter:'왈',title:'춤곡의 발자국 — 왈츠에서 탱고까지',dek:'몸이 먼저 아는 리듬의 역사.',body:'왈츠의 3박자는 회전의 리듬이고, 탱고의 끊어지는 박은 멈춤의 미학입니다. 춤곡은 원래 몸을 움직이기 위한 음악이라, 듣기만 해도 발끝이 먼저 반응합니다. 시대마다 춤이 어떻게 변했는지 박자로 읽어 보세요.',pick:function(t){return /왈츠|waltz|탱고|tango|폴카|polka|마주르카/i.test((t.genreKo||'')+(t.title||'')+(t.titleKo||''))}},
 {id:'winter-night',cat:'계절',letter:'겨',title:'겨울밤 선반 — 따뜻한 음색 모음',dek:'추운 밤, 음색의 온도가 방을 데웁니다.',body:'첼로의 낮은 현, 클라리넷의 목관, 오래된 재즈 녹음의 따뜻한 중역. 겨울밤에는 음색 자체가 난로가 됩니다. 이 선반은 그런 곡들을 모았습니다.',pick:function(t){return (t.moods||[]).some(function(m){return /따뜻|포근|겨울|아늑/.test(m)})}},
 {id:'morning',cat:'아침',letter:'아',title:'아침을 여는 음악 — 가볍게 시작하는 하루',dek:'첫 곡이 하루의 속도를 정합니다.',body:'아침의 음악은 깨우되 놀라게 하지 않아야 합니다. 밝은 조성, 가벼운 리듬, 짧은 곡들로 하루의 첫 20분을 설계해 보세요. 커피가 식기 전에 세 곡이면 충분합니다.',pick:function(t){return (t.moods||[]).some(function(m){return /밝|상쾌|아침|경쾌/.test(m)})}}
];
function render(){
 if(document.getElementById('magPlus'))return true;
 var tracks=(window.LM&&LM.tracks)||[]; if(!tracks.length)return false;
 var host=document.querySelector('main')||document.body;
 var sec=document.createElement('section');sec.id='magPlus';sec.className='mag-plus';
 var html='<h2>더 읽을거리</h2><p class="mag-plus-dek">카탈로그가 자랄수록 함께 늘어나는 주제별 선반입니다.</p><div class="mag-grid">';
 TOPICS.forEach(function(a){
  var picks=tracks.filter(a.pick).slice(0,8);
  if(picks.length<3)return;
  html+='<article class="magcard mag-plus-card" id="mp-'+a.id+'"><span class="letter">'+esc(a.letter)+'</span><span class="cat">'+esc(a.cat)+'</span><h3>'+esc(a.title)+'</h3><p>'+esc(a.dek)+'</p><details><summary>읽기 · 곡 '+picks.length+'개</summary><p>'+esc(a.body)+'</p><ul>'+picks.map(function(t){return '<li><button type="button" class="mp-play" data-mp-play="'+esc(t.id)+'">▶</button> '+esc(t.titleKo||t.title)+' <span>'+esc(t.artist||t.composerKo||t.composer||'')+'</span></li>'}).join('')+'</ul></details></article>';
 });
 html+='</div>';sec.innerHTML=html;host.appendChild(sec);
 sec.addEventListener('click',function(e){var b=e.target.closest('[data-mp-play]');if(b&&window.LM&&LM.player)LM.player.play(b.dataset.mpPlay);});
 return true;
}
var tries=0;var iv=setInterval(function(){tries++;if(render()||tries>40)clearInterval(iv);},500);
})();
