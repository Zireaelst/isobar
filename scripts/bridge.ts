// Bridge real stations (WeatherXM, Sensor.Community) into isobar.
//
//   register        Pick up to 8 stations from app/lib/source-stations.json (WeatherXM first, then
//                   Sensor.Community), give each one a reporter with a 0.02 SOL stake (owner wallet funded
//                   by the deployer) and a device key, and write app/lib/bridge-stations.json. Idempotent.
//   run [--once]    At every closed market in the cell, read each bridged station's live value from its
//                   source, sign it with the station's device key, submit it through the relayer, then
//                   resolve once quorum is in. A station with no fresh reading simply does not report.
//
// Trust model: the bridge holds the device keys, so it is the party vouching for each reading. Every
// report names its source station, so anyone can check a reading against the public API it came from.
//
// Run: npx tsx --env-file=.env.local scripts/bridge.ts register | run [--once]
import { existsSync, writeFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { join } from "node:path";
import { address, getBase58Decoder, type Address } from "@solana/kit";
import {
  fetchConfig,
  fetchMaybeDevice,
  fetchMaybeReporter,
  findConfigPda,
  findDevicePda,
  findReporterPda,
  getRegisterDeviceInstructionAsync,
  getRegisterReporterInstructionAsync,
  getResolveMarketInstructionAsync,
  getSubmitSignedReportInstructionAsync,
} from "../app/generated/isobar";
import { ed25519Instruction, reportMessage } from "../app/lib/device-report";
import { SOURCE_CATALOG, fetchLiveReadings, type CatalogStation } from "../app/lib/sources";
import { devicePublicKey, deviceSign, loadOrCreateDeviceKey } from "./device";
import { clientFor, explorerTx, fetchProgramMarkets, loadSigner, transferSol, withReporters } from "./lib";
import { cellOf } from "./world";

const OUT = "app/lib/bridge-stations.json";
const MAX_REPORTS = 8; // Market stores at most 8 reports
const STAKE = 20_000_000n; // 0.02 SOL, the config minimum
const FUND = 30_000_000n; // stake + reporter and device rent + fees
const SENSOR = 0;
const NUMERIC = 0;
const STATUS_OPEN = 0;
const TICK_MS = 30_000;
const RELAYER_KEY = process.env.RELAYER_KEY ?? "relayer";

export type BridgeStation = CatalogStation & { key: string; label: string; reporter: string };

/** Write a Solana CLI-style keypair file (64 bytes: seed || public key) if it does not exist. */
function ensureKeypair(name: string) {
  const p = join(process.cwd(), ".keys", `${name}.json`);
  if (existsSync(p)) return;
  const { privateKey } = generateKeyPairSync("ed25519");
  const jwk = privateKey.export({ format: "jwk" }) as { d: string; x: string };
  const bytes = [...Buffer.from(jwk.d, "base64url"), ...Buffer.from(jwk.x, "base64url")];
  writeFileSync(p, JSON.stringify(bytes), { mode: 0o600 });
}

async function register() {
  const wx = SOURCE_CATALOG.stations.filter((s) => s.source === "weatherxm");
  // Prefer Sensor.Community sensors that are uploading right now.
  const live = new Map((await fetchLiveReadings()).map((r) => [`${r.source}:${r.id}`, r.tempC]));
  const sc = SOURCE_CATALOG.stations
    .filter((s) => s.source === "sensor.community")
    .sort((a, b) => Number(live.get(`${b.source}:${b.id}`) != null) - Number(live.get(`${a.source}:${a.id}`) != null) || a.id.localeCompare(b.id));
  const picked = [...wx, ...sc].slice(0, MAX_REPORTS);

  const deployer = await loadSigner("deployer");
  const bank = clientFor(deployer);
  const out: BridgeStation[] = [];
  const n = { weatherxm: 0, "sensor.community": 0 };
  for (const s of picked) {
    const i = ++n[s.source];
    const label = `${s.source === "weatherxm" ? "WX" : "SC"}-${String(i).padStart(2, "0")}`;
    const key = `bridge-${label.toLowerCase()}`;
    ensureKeypair(key);
    const owner = await loadSigner(key);
    const client = clientFor(owner);
    const [reporter] = await findReporterPda({ owner: owner.address });

    if (!(await fetchMaybeReporter(client.rpc, reporter)).exists) {
      const { value: balance } = await client.rpc.getBalance(owner.address).send();
      if (balance < FUND) await bank.sendTransaction([transferSol(deployer, owner.address, FUND - balance)]);
      const ix = await getRegisterReporterInstructionAsync({ owner, kind: SENSOR, cell: cellOf(s.lat, s.lon), stake: STAKE });
      const res = await client.sendTransaction([ix]);
      console.log(`${label} ${s.name}: reporter ${reporter}  ${explorerTx(res.context.signature)}`);
    }

    const [devicePda] = await findDevicePda({ reporter });
    if (!(await fetchMaybeDevice(client.rpc, devicePda)).exists) {
      const pub = getBase58Decoder().decode(devicePublicKey(loadOrCreateDeviceKey(key)));
      const ix = await getRegisterDeviceInstructionAsync({ owner, deviceArg: address(pub) });
      const res = await client.sendTransaction([ix]);
      console.log(`${label} device ${pub}  ${explorerTx(res.context.signature)}`);
    }
    out.push({ ...s, key, label, reporter });
  }
  writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(`${out.length} bridged stations -> ${OUT}`);
}

async function tick(stations: BridgeStation[]) {
  const relayer = await loadSigner(RELAYER_KEY);
  const client = clientFor(relayer);
  const [configPda] = await findConfigPda();
  const config = await fetchConfig(client.rpc, configPda);
  const now = BigInt(Math.floor(Date.now() / 1000));
  const cell = BigInt("0x" + SOURCE_CATALOG.cell);
  const due = (await fetchProgramMarkets(client)).filter(
    ({ data: m }) => m.status === STATUS_OPEN && m.kind === NUMERIC && m.cell === cell && now >= m.closeTs
  );
  if (due.length === 0) return;
  const readings = new Map((await fetchLiveReadings(stations)).map((r) => [`${r.source}:${r.id}`, r]));

  for (const { address: market, data: m } of due) {
    const windowEnd = m.closeTs + config.data.reportWindow;
    const reported = new Set<Address>(m.reports.map((r) => r.reporter));
    if (now < windowEnd) {
      for (const s of stations) {
        const reporter = address(s.reporter);
        if (reported.has(reporter) || m.reports.length >= MAX_REPORTS) continue;
        const r = readings.get(`${s.source}:${s.id}`);
        if (r?.tempC == null) {
          console.log(`  ${s.label} ${s.name}: no fresh reading, skipping`);
          continue;
        }
        const value = BigInt(Math.round(r.tempC * 1000));
        try {
          const jwk = loadOrCreateDeviceKey(s.key);
          const msg = reportMessage(market, value);
          const verify = ed25519Instruction(devicePublicKey(jwk), deviceSign(jwk, msg), msg);
          const submit = await getSubmitSignedReportInstructionAsync({ relayer, reporter, market, value });
          const sig = (await client.sendTransaction([verify, submit])).context.signature;
          reported.add(reporter);
          m.reports.push({ reporter, value });
          console.log(`  ${s.label} ${s.name} (${r.source}, ${r.observedAt}): ${r.tempC.toFixed(2)} °C  ${explorerTx(sig)}`);
        } catch (e) {
          console.warn(`  ${s.label} report failed:`, (e as Error).message);
        }
      }
    }
    if (m.reports.length >= m.minReports || now >= windowEnd) {
      try {
        const ix = await getResolveMarketInstructionAsync({ cranker: relayer, market });
        const res = await client.sendTransaction([withReporters(ix, m.reports.map((r) => r.reporter))]);
        console.log(`Resolved ${market}: "${m.question}"  ${explorerTx(res.context.signature)}`);
      } catch (e) {
        console.warn(`Resolve ${market} failed:`, (e as Error).message);
      }
    }
  }
}

async function run(once: boolean) {
  const { default: stations } = (await import("../app/lib/bridge-stations.json")) as { default: BridgeStation[] };
  if (stations.length === 0) throw new Error(`No bridged stations yet. Run: scripts/bridge.ts register`);
  console.log(`Bridge: ${stations.length} real stations${once ? " (single tick)" : `, tick ${TICK_MS / 1000}s`}`);
  do {
    try {
      await tick(stations);
    } catch (e) {
      console.error("tick failed:", (e as Error).message);
    }
    if (!once) await new Promise((r) => setTimeout(r, TICK_MS));
  } while (!once);
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === "register") return register();
  if (cmd === "run") return run(process.argv.includes("--once"));
  console.log("Usage: scripts/bridge.ts register | run [--once]");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
