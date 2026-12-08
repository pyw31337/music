#!/bin/sh
# 렛츠뮤직 AI 채널 — 직접 생성 트랙 (Pickle music CLI)
# 사용: sh gen.sh <시작번호> <끝번호>
# 반드시 워크스페이스 루트(/workspace)에서 실행한다. 결과는 repos/music/audio/ai-channel/ 에 쌓인다.
cd /workspace || exit 1

run() { # $1=file  $2=prompt
  f="repos/music/audio/ai-channel/$1"; p="$2"
  if [ -s "$f" ]; then echo "skip $f"; return; fi
  echo "=== $f"
  music "$p" --out "$f" || echo "FAIL $f"
}

case "$1" in
  1) run t01.mp3 "Instrumental ambient piano for the hour before dawn. Felt piano with soft pedal noise, distant warm string pad, very slow tempo about 60 BPM, spacious reverb, gentle tape hiss. Calm, intimate, no vocals, no drums. Two minutes." ;;
  2) run t02.mp3 "Instrumental lo-fi hip hop for late-night study. Warm dusty vinyl crackle, mellow Rhodes electric piano chords, soft swung boom-bap drums, upright bass, subtle tape saturation. No vocals, no lyrics. Relaxed tempo around 78 BPM, two minutes." ;;
  3) run t03.mp3 "Instrumental rain-day ambient for deep focus. Gentle rain on a window, soft piano notes, warm analog pad, no drums, no vocals. Rainy Seoul afternoon mood, around 68 BPM, two minutes." ;;
  4) run t04.mp3 "Instrumental warm jazz trio for a quiet Sunday morning cafe. Brushed drums, walking upright bass, soft jazz guitar comping and a lyrical piano solo. Relaxed swing around 96 BPM, warm analog recording, no vocals, two minutes." ;;
  5) run t05.mp3 "Instrumental bossa nova and nu-jazz guitar for an early summer evening walk. Nylon-string guitar, light shaker and brushes, warm electric piano, soft flute. Airy and optimistic, around 104 BPM, no vocals, two minutes." ;;
  6) run t06.mp3 "Instrumental cinematic film score, opening scene. Slow piano motif, intimate strings, soft low percussion swell, wide reverb. Emotional and restrained, around 72 BPM, no vocals, two minutes." ;;
  7) run t07.mp3 "Instrumental deep ambient drone for sleep. Long evolving analog pads, sub-bass hum, distant wind, no rhythm, no melody lead, no vocals. Very slow, around 50 BPM feel, two minutes." ;;
  8) run t08.mp3 "Instrumental cozy acoustic evening music. Fingerpicked acoustic guitar, soft upright piano, brushed snare, warm double bass, faint kettle and room ambience. Homely and unhurried, around 88 BPM, no vocals, two minutes." ;;
  9) run t09.mp3 "Instrumental chillout downtempo for a neon-lit city night. Warm analog synth chords, soft filtered beat, mellow bass, sparse electric piano, subtle vinyl noise. Around 92 BPM, no vocals, two minutes." ;;
  10) run t10.mp3 "Instrumental bright minimal piano for getting ready on a weekend morning. Felt piano arpeggios, glockenspiel accents, soft shaker, light brushed drums, warm room reverb. Optimistic and clean, around 100 BPM, no vocals, two minutes." ;;
  11) run t11.mp3 "Instrumental neoclassical piano for deep concentration. Repeated gentle arpeggio pattern, soft cello counterline, subtle felt piano texture, almost no percussion. Around 70 BPM, no vocals, two minutes." ;;
  12) run t12.mp3 "Instrumental ambient for stargazing. Shimmering pads, soft granular textures, distant piano harmonics, gentle low pulse, no drums, no vocals. Wide and quiet, around 55 BPM, two minutes." ;;
  *) echo "range?" ;;
esac
