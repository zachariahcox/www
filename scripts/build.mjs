import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  root,
  snapshotPath,
  readJson,
  validSnapshot,
} from "./contributions.mjs";

export const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const start = "<!-- contributions:start -->";
const end = "<!-- contributions:end -->";

export function renderPage(template, snapshot, config) {
  if (!template.includes(start) || !template.includes(end))
    throw new Error("Missing contribution template markers");
  if (!validSnapshot(snapshot, config)) return template;
  const cards = snapshot.projects
    .map((project, index) => {
      const { title, url, number, mergedAt } = project.pullRequest;
      const repository = escapeHtml(project.repository);
      const description = project.description
        ? `<p>${escapeHtml(project.description)}</p>`
        : "";
      const date = new Intl.DateTimeFormat("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(mergedAt));
      return `<li><article class="note-card contribution-card ${index % 2 ? "keyboard-project" : "security-project"}"><span class="compact-icon compact-branch" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M6 7v10m12-10a8 8 0 0 1-8 8H6"/></svg></span><div class="compact-body"><h3><a class="contribution-repo-url" href="https://github.com/${repository}">${repository}</a></h3>${description}<a class="contribution-pr" href="${escapeHtml(url)}">Merged #${number} · ${escapeHtml(title)} <span aria-hidden="true">↗</span></a></div><time class="contribution-when" datetime="${escapeHtml(mergedAt)}">${date}</time></article></li>`;
    })
    .join("\n");
  return (
    template.slice(0, template.indexOf(start) + start.length) +
    `\n<ul class="projects-grid compact-list contribution-list">${cards}</ul>\n` +
    template.slice(template.indexOf(end))
  );
}

export async function build() {
  const config = await readJson(path.join(root, "contributions.config.json"));
  let snapshot;
  try {
    snapshot = await readJson(snapshotPath);
  } catch {
    console.warn(
      "No saved contribution data; using the original project cards.",
    );
  }
  if (snapshot && !validSnapshot(snapshot, config))
    console.warn(
      "Invalid contribution data; using the original project cards.",
    );
  const template = await readFile(path.join(root, "index.html"), "utf8");
  const output = path.join(root, "_site");
  await mkdir(output, { recursive: true });
  await writeFile(
    path.join(output, "index.html"),
    renderPage(template, snapshot, config),
  );
  // Publish only site assets. Source, workflow files, and tests stay outside the published artifact.
  for (const file of ["styles.css", "favicon.svg", "CNAME", ".nojekyll"])
    await copyFile(path.join(root, file), path.join(output, file));
  await mkdir(path.join(output, "assets/brands"), { recursive: true });
  for (const brand of [
    "github.svg",
    "microsoft.png",
    "sas.png",
    "slsa.svg",
    "nvidia.svg",
  ]) {
    await copyFile(
      path.join(root, "assets/brands", brand),
      path.join(output, "assets/brands", brand),
    );
  }
  await mkdir(path.join(output, "assets/images"), { recursive: true });
  await copyFile(
    path.join(root, "assets/images/zachariah-cox.jpg"),
    path.join(output, "assets/images/zachariah-cox.jpg"),
  );
  console.log("Built static site in _site/");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await build();
