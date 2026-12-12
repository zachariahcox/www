import path from "node:path";
import { root, readJson, refresh } from "./contributions.mjs";
const config = await readJson(path.join(root, "contributions.config.json"));
const result = await refresh(config);
if (result.error)
  console.warn(
    `Contribution refresh failed: ${result.error}. Existing snapshot and fallback cards are unchanged.`,
  );
else
  console.log(
    `${result.changed ? "Updated" : "Kept"} ${result.snapshot.projects.length} public project contributions.`,
  );
