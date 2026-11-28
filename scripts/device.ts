// Device keys for simulated stations: Ed25519 keys kept in .keys/device-<station>.json (JWK).
// A real station would keep this key in its hardware; the owner wallet only stakes and registers it.
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Jwk = { kty: string; crv: string; x: string; d: string };

const path = (station: string) => join(process.cwd(), ".keys", `device-${station}.json`);

export function loadOrCreateDeviceKey(station: string): Jwk {
  const p = path(station);
  if (existsSync(p)) return JSON.parse(readFileSync(p, "utf8"));
  const { privateKey } = generateKeyPairSync("ed25519");
  const jwk = privateKey.export({ format: "jwk" }) as Jwk;
  writeFileSync(p, JSON.stringify(jwk), { mode: 0o600 });
  return jwk;
}

export function hasDeviceKey(station: string) {
  return existsSync(path(station));
}

export function devicePublicKey(jwk: Jwk): Uint8Array {
  return new Uint8Array(Buffer.from(createPublicKey({ key: jwk, format: "jwk" }).export({ format: "jwk" }).x as string, "base64url"));
}

export function deviceSign(jwk: Jwk, message: Uint8Array): Uint8Array {
  return new Uint8Array(sign(null, message, createPrivateKey({ key: jwk, format: "jwk" })));
}
