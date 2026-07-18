import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const output = join(tmpdir(), `slovely-admin-openapi-${process.pid}.ts`);
try {
  execFileSync("node_modules/.bin/openapi-typescript", [
    "../slovely-spec/api/openapi.yaml",
    "-o",
    output,
  ], { stdio: "inherit" });
  const generated = readFileSync(output, "utf8");
  const checkedIn = readFileSync("typescript/src/generated/api.ts", "utf8");
  if (generated !== checkedIn) {
    throw new Error("Generated REST contract is stale; run npm run contract:generate");
  }
} finally {
  rmSync(output, { force: true });
}
