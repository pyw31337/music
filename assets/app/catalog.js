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
