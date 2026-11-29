#!/usr/bin/env node
import { printResults, runPreflight } from "./preflight-lib.mjs";

function parseArgs(argv) {
  const args = { auth: "none", sample: undefined, url: undefined };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--auth" && argv[i + 1]) {
      args.auth = argv[++i];
    } else if (token === "--sample" && argv[i + 1]) {
      args.sample = argv[++i];
    } else if (!token.startsWith("-")) {
      positional.push(token);
    }
  }
  args.url = positional[0];
  return args;
}

const { url, auth, sample } = parseArgs(process.argv.slice(2));
if (!url) {
  console.error("Usage: node scripts/preflight.mjs <mcp-url> [--auth oauth] [--sample '<json>']");
  process.exit(2);
}
if (auth !== "none" && auth !== "oauth") {
  console.error("--auth must be 'none' or 'oauth'");
  process.exit(2);
}

const results = await runPreflight({ url, auth, sampleCall: sample });
printResults(results);
if (results.some((r) => r.level === "fail")) process.exit(1);