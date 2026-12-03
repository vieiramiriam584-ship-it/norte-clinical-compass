import { build } from "esbuild";
import { resolve } from "node:path";
const mock = resolve("scripts/journal-browser/mock-workspace.ts");
await build({
  entryPoints: ["scripts/journal-browser/fixture.tsx"], bundle: true, minify: true, format: "iife", platform: "browser", target: "es2022",
  outfile: process.env.JOURNAL_TEST_BUNDLE || "/tmp/journal-browser.js", define: { "process.env.NODE_ENV": '"production"' },
  alias: Object.fromEntries([
    ...["@/lib/db/use-app", "@/lib/db/workspace", "@/lib/db/account-patient", "@/lib/db/medication-inventory", "@/lib/db/patients", "@/lib/ai/interpret.functions", "@tanstack/react-start"].map(name => [name, mock]),
    ["@tanstack/react-router", resolve("scripts/journal-browser/mock-router.tsx")],
  ]),
});
