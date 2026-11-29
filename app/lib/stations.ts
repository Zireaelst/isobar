// Labels for reporters registered on devnet (reporter PDA -> station).
// - Bridged: real WeatherXM and Sensor.Community stations (app/lib/bridge-stations.json, scripts/bridge.ts).
// - Simulated: the first seven demo stations (scripts/world.ts), kept for history.
import bridged from "./bridge-stations.json";
import { sourceName, sourceUrl, type CatalogStation } from "./sources";

export type StationLabel = {
  id: string;
  area: string;
  lat?: number;
  lon?: number;
  /** Real source for bridged stations. */
  source?: string;
  url?: string;
  simulated?: boolean;
};

const SIMULATED: Record<string, StationLabel> = {
  BXyekpkhs3qPKGuXZxodVd5Q7BqgtoE3p3Vi85j1MVhB: { id: "ST-0001", area: "Lewisham", lat: 51.4584, lon: -0.04816 },
  ADqkHbUDsRiyq2gZxdjtoXdrzkCSX6DvrfDi2Em97Boj: { id: "ST-0002", area: "Peckham", lat: 51.476, lon: -0.06882 },
  DvwCTdesrkenpgXjrddr749DKTCAWyU8wk49SgKDjhd6: { id: "ST-0003", area: "East Dulwich", lat: 51.45691, lon: -0.08043 },
  GB3JJq3mpy4kcMdYk8DGCKxSkzA2mXAvSxUWEeLeNqvP: { id: "ST-0004", area: "Catford", lat: 51.4393, lon: -0.05977 },
  "8Et3E1joceasa7nHxqC7JVfUmt9RiSadXwXJmBUYxnsb": { id: "ST-0005", area: "Hither Green", lat: 51.44079, lon: -0.02751 },
  "8ZVrL2UELtzvD6Ln1ZqJisW7E1tq3YNBTCEyuyoXR3h7": { id: "ST-0006", area: "Blackheath", lat: 51.45987, lon: -0.01589 },
  DztmC6khM3FNfgH2raDh1NQ786Q9NBdKKqMqFF9BVUMQ: { id: "ST-0007", area: "Greenwich", lat: 51.47748, lon: -0.03654 },
  DqW1NKmxmMwcdUFjYnweaVTNZi7aN4jDQ2Cu8MW5rL87: { id: "HU-0001", area: "London" },
  "2rBV8uXypVt21fSAEHEQbgPJ1hGD9fpGVDaGqRxgBkDJ": { id: "HU-0002", area: "London" },
  FkrUTu1GGqvb8ro2crsa2LKfmRdfDmfYKz6c6Hhgoozk: { id: "HU-0003", area: "London" },
};
for (const v of Object.values(SIMULATED)) if (v.id.startsWith("ST-")) v.simulated = true;

const BRIDGED: Record<string, StationLabel> = Object.fromEntries(
  (bridged as (CatalogStation & { label: string; reporter: string })[]).map((b) => [
    b.reporter,
    { id: b.label, area: b.name, lat: b.lat, lon: b.lon, source: sourceName(b.source), url: sourceUrl(b) },
  ])
);

export const STATION_LABELS: Record<string, StationLabel> = { ...SIMULATED, ...BRIDGED };

export function stationLabel(reporter: string): StationLabel {
  return STATION_LABELS[reporter] ?? { id: `${reporter.slice(0, 4)}…${reporter.slice(-4)}`, area: "Reporter" };
}
