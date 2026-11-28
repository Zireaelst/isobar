// Labels for the demo stations registered on devnet (reporter PDA -> station).
// Source of truth for coordinates: scripts/world.ts.
export const STATION_LABELS: Record<string, { id: string; area: string }> = {
  BXyekpkhs3qPKGuXZxodVd5Q7BqgtoE3p3Vi85j1MVhB: { id: "ST-0001", area: "Lewisham" },
  ADqkHbUDsRiyq2gZxdjtoXdrzkCSX6DvrfDi2Em97Boj: { id: "ST-0002", area: "Peckham" },
  DvwCTdesrkenpgXjrddr749DKTCAWyU8wk49SgKDjhd6: { id: "ST-0003", area: "East Dulwich" },
  GB3JJq3mpy4kcMdYk8DGCKxSkzA2mXAvSxUWEeLeNqvP: { id: "ST-0004", area: "Catford" },
  "8Et3E1joceasa7nHxqC7JVfUmt9RiSadXwXJmBUYxnsb": { id: "ST-0005", area: "Hither Green" },
  "8ZVrL2UELtzvD6Ln1ZqJisW7E1tq3YNBTCEyuyoXR3h7": { id: "ST-0006", area: "Blackheath" },
  DztmC6khM3FNfgH2raDh1NQ786Q9NBdKKqMqFF9BVUMQ: { id: "ST-0007", area: "Greenwich" },
  DqW1NKmxmMwcdUFjYnweaVTNZi7aN4jDQ2Cu8MW5rL87: { id: "HU-0001", area: "London" },
  "2rBV8uXypVt21fSAEHEQbgPJ1hGD9fpGVDaGqRxgBkDJ": { id: "HU-0002", area: "London" },
  FkrUTu1GGqvb8ro2crsa2LKfmRdfDmfYKz6c6Hhgoozk: { id: "HU-0003", area: "London" },
};

export function stationLabel(reporter: string) {
  return STATION_LABELS[reporter] ?? { id: `${reporter.slice(0, 4)}…${reporter.slice(-4)}`, area: "Reporter" };
}
