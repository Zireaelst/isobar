// Find the real stations inside the market cell and write app/lib/source-stations.json.
// - WeatherXM: every resolution-7 child of the cell that has an active device.
// - Sensor.Community: temperature sensors whose position falls inside the cell (outdoor only).
// Run: npx tsx scripts/discover-sources.ts
import { writeFileSync } from "node:fs";
import { cellToChildren, cellToLatLng, getHexagonEdgeLengthAvg, latLngToCell } from "h3-js";
import { type Catalog, type CatalogStation, scAreaTemperatures, wxmCellDevices } from "../app/lib/sources";
import { CELL_RES, CITY } from "./world";

const OUT = "app/lib/source-stations.json";

async function main() {
  const cell = latLngToCell(CITY.lat, CITY.lon, CELL_RES);
  const [lat, lon] = cellToLatLng(cell);
  // A circle that covers the whole hexagon (circumradius = edge length), plus a margin.
  const radiusKm = Math.ceil(getHexagonEdgeLengthAvg(CELL_RES, "km") * 1.15);
  const stations: CatalogStation[] = [];

  // WeatherXM: ask each resolution-7 child; most are empty and answer with [].
  const children = cellToChildren(cell, 7);
  const lists = await Promise.all(children.map((c) => wxmCellDevices(c).then((d) => ({ c, d })).catch(() => ({ c, d: [] }))));
  for (const { c, d } of lists) {
    for (const dev of d) {
      if (!dev.isActive || !dev.cellCenter) continue;
      stations.push({ source: "weatherxm", id: dev.id, name: dev.name, lat: dev.cellCenter.lat, lon: dev.cellCenter.lon, cellIndex: c, hardware: dev.bundle?.name });
    }
  }

  // Sensor.Community: outdoor temperature sensors uploading right now whose position is inside the cell.
  const sc = await scAreaTemperatures(lat, lon, radiusKm);
  for (const [id, r] of sc) {
    if (r.indoor || latLngToCell(r.lat, r.lon, CELL_RES) !== cell) continue;
    stations.push({ source: "sensor.community", id, name: `Sensor #${id}`, lat: r.lat, lon: r.lon, hardware: r.type });
  }

  stations.sort((a, b) => a.source.localeCompare(b.source) || a.id.localeCompare(b.id));
  const catalog: Catalog = { cell, center: { lat, lon }, radiusKm, generatedAt: new Date().toISOString(), stations };
  writeFileSync(OUT, JSON.stringify(catalog, null, 2) + "\n");
  const n = (s: string) => stations.filter((x) => x.source === s).length;
  console.log(`cell ${cell}: ${n("weatherxm")} WeatherXM + ${n("sensor.community")} Sensor.Community stations -> ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
