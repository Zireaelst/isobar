// Live readings from real, open sensor networks inside an isobar cell.
//
// - WeatherXM: a DePIN weather network that also indexes stations by H3 cell. Its public API (the one its
//   explorer uses) lists the devices in a resolution-7 cell with their latest observation. Station
//   positions are published as the cell centre, not the exact address.
// - Sensor.Community: an open citizen-science network (open data). The data API returns the last
//   ~5 minutes of measurements for an area and a list of sensor types.
//
// The catalog of stations that sit inside the market cell lives in source-stations.json and is refreshed
// by scripts/discover-sources.ts, so a live read is a handful of small requests instead of a scan.
import catalog from "./source-stations.json";

export type SourceKind = "weatherxm" | "sensor.community";

export type CatalogStation = {
  source: SourceKind;
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** WeatherXM resolution-7 cell the device belongs to. */
  cellIndex?: string;
  hardware?: string;
};

export type Catalog = {
  cell: string;
  center: { lat: number; lon: number };
  radiusKm: number;
  generatedAt: string;
  stations: CatalogStation[];
};

export type LiveReading = CatalogStation & { tempC: number | null; observedAt: string | null; url: string };

export const SOURCE_CATALOG = catalog as Catalog;

const WXM_API = "https://api.weatherxm.com/api/v1";
const SC_API = "https://data.sensor.community/airrohr/v1";
const HEADERS = { "user-agent": "isobar/0.1 (+https://github.com/Zireaelst/isobar)", accept: "application/json" };
/** Sensor.Community sensor types that report temperature. */
export const SC_TEMP_TYPES = ["BME280", "BMP280", "DHT22", "SHT31", "SHT30", "SHT35", "HTU21D", "DS18B20"];
/** A reading older than this is treated as missing. */
export const MAX_AGE_MS = 45 * 60 * 1000;

export function sourceUrl(s: CatalogStation) {
  return s.source === "weatherxm"
    ? `https://explorer.weatherxm.com/cells/${s.cellIndex}`
    : `https://maps.sensor.community/#15/${s.lat.toFixed(4)}/${s.lon.toFixed(4)}`;
}

export function sourceName(source: SourceKind) {
  return source === "weatherxm" ? "WeatherXM" : "Sensor.Community";
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: HEADERS, cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

type WxmDevice = { id: string; name: string; isActive?: boolean; cellCenter?: { lat: number; lon: number }; bundle?: { name?: string }; current_weather?: { timestamp?: string; temperature?: number } };

/** WeatherXM devices in one resolution-7 cell. */
export function wxmCellDevices(cellIndex: string) {
  return getJson<WxmDevice[]>(`${WXM_API}/cells/${cellIndex}/devices`);
}

type ScRow = {
  timestamp: string;
  sensor: { id: number; sensor_type: { name: string } };
  location: { latitude: string; longitude: string; indoor?: number };
  sensordatavalues: { value_type: string; value: string }[];
};

/** Latest temperature per Sensor.Community sensor in an area (last ~5 minutes of uploads). */
export async function scAreaTemperatures(lat: number, lon: number, radiusKm: number) {
  const rows = await getJson<ScRow[]>(`${SC_API}/filter/area=${lat},${lon},${radiusKm}&type=${SC_TEMP_TYPES.join(",")}`);
  const latest = new Map<string, { tempC: number; observedAt: string; lat: number; lon: number; type: string; indoor: boolean }>();
  for (const r of rows) {
    const t = r.sensordatavalues.find((v) => v.value_type === "temperature");
    if (!t) continue;
    const observedAt = r.timestamp.replace(" ", "T") + "Z"; // the API returns UTC without a zone
    const id = String(r.sensor.id);
    const prev = latest.get(id);
    if (prev && prev.observedAt >= observedAt) continue;
    latest.set(id, {
      tempC: Number(t.value),
      observedAt,
      lat: Number(r.location.latitude),
      lon: Number(r.location.longitude),
      type: r.sensor.sensor_type.name,
      indoor: r.location.indoor === 1,
    });
  }
  return latest;
}

/** Current readings for every catalogued station. A station that did not answer gets tempC = null. */
export async function fetchLiveReadings(stations: CatalogStation[] = SOURCE_CATALOG.stations): Promise<LiveReading[]> {
  const { center, radiusKm } = SOURCE_CATALOG;
  const wxmCells = [...new Set(stations.filter((s) => s.source === "weatherxm").map((s) => s.cellIndex!))];
  const [wxm, sc] = await Promise.all([
    Promise.all(wxmCells.map((c) => wxmCellDevices(c).catch(() => [] as WxmDevice[]))).then((lists) => new Map(lists.flat().map((d) => [d.id, d]))),
    stations.some((s) => s.source === "sensor.community") ? scAreaTemperatures(center.lat, center.lon, radiusKm).catch(() => new Map()) : new Map(),
  ]);
  const now = Date.now();
  return stations.map((s) => {
    let tempC: number | null = null;
    let observedAt: string | null = null;
    if (s.source === "weatherxm") {
      const w = wxm.get(s.id)?.current_weather;
      if (typeof w?.temperature === "number" && w.timestamp) [tempC, observedAt] = [w.temperature, w.timestamp];
    } else {
      const r = sc.get(s.id);
      if (r) [tempC, observedAt] = [r.tempC, r.observedAt];
    }
    if (observedAt && now - Date.parse(observedAt) > MAX_AGE_MS) tempC = null; // stale counts as missing
    return { ...s, tempC, observedAt, url: sourceUrl(s) };
  });
}

/** Median of the readings that are present, as the program would compute it. */
export function medianOf(values: number[]) {
  const v = [...values].sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
