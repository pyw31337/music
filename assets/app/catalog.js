window.loadLetsMusicCatalog = async function () {
  if (typeof DecompressionStream !== "function") {
    throw new Error("This browser cannot open the compressed music catalog.");
  }
  const response = await fetch("data/catalog.json.gz");
  if (!response.ok) throw new Error(`catalog.json.gz: HTTP ${response.status}`);
  if (!response.body) throw new Error("The compressed music catalog response has no body.");
  const decompressed = response.body.pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(decompressed).text());
};

window.musicTitlePrimary = function (work) {
  return work && (work.title_ko || work.title_original || work.title) || "제목 미상";
};

window.musicTitleOriginal = function (work) {
  if (!work) return "";
  const original = work.title_original || work.title_en || work.title || "";
  return original && original !== musicTitlePrimary(work) ? original : "";
};

window.musicRecordingStreamAllowed = function (recording) {
  if (!recording) return false;
  const rights = recording.rights || {};
  if (rights.playback_mode) return rights.playback_mode === "source_stream";
  const license = String(recording.license || "").toLowerCase();
  return license.includes("creativecommons.org/publicdomain/zero/")
    || license.includes("creativecommons.org/publicdomain/mark/")
    || license.includes("creativecommons.org/licenses/publicdomain/")
    || /creativecommons\.org\/licenses\/by(?:-sa)?\//.test(license);
};

window.musicHasPlayableRecording = function (work) {
  return !!work && Array.isArray(work.recordings) && work.recordings.some(musicRecordingStreamAllowed);
};
