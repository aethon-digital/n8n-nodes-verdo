// tsc only emits .js/.d.ts; copy each node's icon and codex file next to its compiled node.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

for (const dir of readdirSync("nodes")) {
  const from = join("nodes", dir);
  const to = join("dist", "nodes", dir);
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from)) {
    if (f.endsWith(".svg") || f.endsWith(".png") || f.endsWith(".node.json")) cpSync(join(from, f), join(to, f));
  }
}
console.log("assets copied");
