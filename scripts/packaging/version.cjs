// Run from the source checkout. Only ephemeral nightly builds change version.
const fs = require("node:fs");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const tag = process.env.TAG;
if (tag === "nightly") {
  const [major, minor, patch] = pkg.version.split(".");
  const run = process.env.GITHUB_RUN_NUMBER;
  if (!/^\d+\.\d+\.\d+$/.test(pkg.version) || !/^\d+$/.test(run)) {
    throw Error("Expected a stable base version and a workflow run number");
  }
  pkg.version = `${major}.${minor}.${Number(patch) + 1}-nightly.${run}`;
  fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
} else if (tag !== "v" + pkg.version || !/^v\d+\.\d+\.\d+$/.test(tag)) {
  throw Error("Expected a stable tag matching package.json");
}
