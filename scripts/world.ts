// Demo world: one city, six simulated sensor stations. All stations share one H3 cell
// so they can report on the same markets. Station 4 is deliberately miscalibrated.
import { latLngToCell } from "h3-js";

/** H3 resolution for market cells (res 5 ≈ 250 km²). Central London sits on a cell junction,
 * so the demo uses the south-east London cell and places every station inside it. */
export const CELL_RES = 5;

export const CITY = { name: "London", lat: 51.4584, lon: -0.0482 };

export type Station = { key: string; area: string; lat: number; lon: number; biasC: number; loan?: boolean };

export const STATIONS: Station[] = [
  { key: "station-1", area: "Lewisham", lat: 51.4584, lon: -0.04816, biasC: 0 },
  { key: "station-2", area: "Peckham", lat: 51.476, lon: -0.06882, biasC: 0 },
  { key: "station-3", area: "East Dulwich", lat: 51.45691, lon: -0.08043, biasC: 0 },
  { key: "station-4", area: "Catford", lat: 51.4393, lon: -0.05977, biasC: -4 }, // faulty on purpose
  { key: "station-5", area: "Hither Green", lat: 51.44079, lon: -0.02751, biasC: 0 },
  { key: "station-6", area: "Blackheath", lat: 51.45987, lon: -0.01589, biasC: 0 },
  // Joins later with a stake financed by the credit vault (scripts/vault.ts join).
  { key: "station-7", area: "Greenwich", lat: 51.47748, lon: -0.03654, biasC: 0, loan: true },
];

export function cellOf(lat: number, lon: number): bigint {
  return BigInt("0x" + latLngToCell(lat, lon, CELL_RES));
}

export const CITY_CELL = cellOf(CITY.lat, CITY.lon);

for (const s of STATIONS) {
  if (cellOf(s.lat, s.lon) !== CITY_CELL) throw new Error(`${s.key} is outside the ${CITY.name} cell`);
}

/** Current 2 m temperature in °C from Open-Meteo (no API key needed). */
export async function currentTempC(lat: number, lon: number): Promise<number> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  const json = (await res.json()) as { current: { temperature_2m: number } };
  return json.current.temperature_2m;
}

/** Reading a station would report: real temperature + small sensor noise + its bias. */
export async function stationReadingMilli(s: Station): Promise<bigint> {
  const t = await currentTempC(s.lat, s.lon);
  const noise = (Math.random() - 0.5) * 0.6;
  return BigInt(Math.round((t + noise + s.biasC) * 1000));
}
