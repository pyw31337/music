/* Private, browser-local playlists. Track audio is never uploaded or copied here. */
(function () {
  const KEY = "letsMusicPlaylistsV1";
  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(value) ? value.filter(p => p && p.id && p.name && Array.isArray(p.trackIds)) : [];
    } catch (_) { return []; }
  }
  function write(items) { localStorage.setItem(KEY, JSON.stringify(items)); }
  async function add(trackId, requestedName) {
    const items = read();
    const menu = items.map(p => p.name).join(", ");
    const asked = requestedName || (window.LdsControls ? await window.LdsControls.prompt(`저장할 플레이리스트 이름을 입력해 주세요.${menu ? `\n기존 목록: ${menu}` : ""}`, { title: "플레이리스트", ok: "담기" }) : "");
    const name = (asked || "").trim();
    if (!name) return null;
    let list = items.find(p => p.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!list) {
      list = { id: (crypto.randomUUID ? crypto.randomUUID() : `pl-${Date.now()}`), name, trackIds: [], updatedAt: new Date().toISOString() };
      items.unshift(list);
    }
    if (!list.trackIds.includes(trackId)) list.trackIds.push(trackId);
    list.updatedAt = new Date().toISOString();
    write(items);
    return list;
  }
  function removeTrack(playlistId, trackId) {
    const items = read();
    const list = items.find(p => p.id === playlistId);
    if (!list) return;
    list.trackIds = list.trackIds.filter(id => id !== trackId);
    list.updatedAt = new Date().toISOString();
    write(items);
  }
  function remove(playlistId) { write(read().filter(p => p.id !== playlistId)); }
  window.LetsMusicPlaylists = { all: read, add, removeTrack, remove };
})();
