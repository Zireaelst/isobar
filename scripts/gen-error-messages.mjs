// Writes app/lib/error-messages.ts from the program IDL. The Codama client strips error messages
// in production builds, so the app keeps its own copy. Runs as part of `npm run codama:js`.
import { readFileSync, writeFileSync } from "node:fs";

const idl = JSON.parse(readFileSync("anchor/target/idl/isobar.json", "utf8"));
const lines = [
  "// Generated from the program IDL: error messages that stay available in production builds",
  '// (the Codama client strips them when NODE_ENV is "production").',
  "export const PROGRAM_ERROR_MESSAGES: Record<number, string> = {",
  ...idl.errors.map((e) => `  ${e.code}: ${JSON.stringify(e.msg ?? e.name)},`),
  "};",
  "",
];
writeFileSync("app/lib/error-messages.ts", lines.join("\n"));
