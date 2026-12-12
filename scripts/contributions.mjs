import { readFile, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const snapshotPath = path.join(root, "data/contributions.json");
export const readJson = async (file) =>
  JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));
const repoPattern = /^[a-z\d_.-]+\/[a-z\d_.-]+$/i;

export async function githubJson(
  url,
  { fetchImpl = fetch, token = process.env.GITHUB_TOKEN } = {},
) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "zachariahcox-www",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetchImpl(url, {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
  return response.json();
}

function isExcludedRepository(repository, config) {
  const name = repository.toLowerCase();
  const owner = name.split("/")[0];
  return (
    config.excludeRepositories.some((repo) => repo.toLowerCase() === name) ||
    (config.excludeOwners ?? []).some(
      (excluded) => excluded.toLowerCase() === owner,
    )
  );
}
export function selectProjects(items, config) {
  const contributions = items
    .flatMap((item) => {
      const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)$/.exec(
        item.html_url ?? "",
      );
      const mergedAt = item.pull_request?.merged_at;
      if (
        !match ||
        !repoPattern.test(match[1]) ||
        !Number.isFinite(Date.parse(mergedAt)) ||
        item.user?.login?.toLowerCase() !== config.username.toLowerCase() ||
        isExcludedRepository(match[1], config) ||
        typeof item.title !== "string"
      )
        return [];
      return [
        {
          repository: match[1],
          pullRequest: {
            title: item.title.trim(),
            url: item.html_url,
            number: Number(match[2]),
            mergedAt,
          },
        },
      ];
    })
    .sort(
      (a, b) =>
        Date.parse(b.pullRequest.mergedAt) -
          Date.parse(a.pullRequest.mergedAt) ||
        a.pullRequest.url.localeCompare(b.pullRequest.url),
    );
  const seen = new Set();
  return contributions.filter((item) => {
    const key = item.repository.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function validSnapshot(snapshot, config) {
  return (
    snapshot?.version === 1 &&
    snapshot.username === config.username &&
    Array.isArray(snapshot.projects) &&
    snapshot.projects.length > 0 &&
    snapshot.projects.length <= config.limit &&
    new Set(snapshot.projects.map((p) => p.repository?.toLowerCase())).size ===
      snapshot.projects.length &&
    snapshot.projects.every(
      (project) =>
        repoPattern.test(project.repository ?? "") &&
        !isExcludedRepository(project.repository, config) &&
        typeof project.description === "string" &&
        typeof project.pullRequest?.title === "string" &&
        Number.isSafeInteger(project.pullRequest.number) &&
        project.pullRequest.number > 0 &&
        project.pullRequest.url ===
          `https://github.com/${project.repository}/pull/${project.pullRequest.number}` &&
        Number.isFinite(Date.parse(project.pullRequest.mergedAt)),
    )
  );
}

export async function fetchContributions(config, options = {}) {
  if (
    !/^[a-z\d-]+$/i.test(config.username) ||
    !Number.isInteger(config.limit) ||
    config.limit < 1 ||
    config.limit > 4
  )
    throw new Error("Invalid contribution configuration");
  const query = `author:${config.username} is:pr is:merged is:public`;
  const items = [];
  for (let page = 1; ; page++) {
    const url = new URL("https://api.github.com/search/issues");
    url.search = new URLSearchParams({
      q: query,
      per_page: "100",
      page: String(page),
      sort: "updated",
      order: "desc",
    });
    const result = await githubJson(url, options);
    if (
      result.incomplete_results ||
      !Array.isArray(result.items) ||
      !Number.isInteger(result.total_count) ||
      result.total_count > 1000
    )
      throw new Error(
        "GitHub search is incomplete; keeping the saved contributions",
      );
    items.push(...result.items);
    if (items.length >= result.total_count) break;
    if (result.items.length === 0 || page >= 10)
      throw new Error("GitHub search pagination is incomplete");
  }
  const projects = [];
  for (const project of selectProjects(items, config)) {
    const repository = await githubJson(
      `https://api.github.com/repos/${project.repository}`,
      options,
    );
    if (repository.private !== false || repository.visibility === "private")
      continue;
    projects.push({
      ...project,
      description:
        typeof repository.description === "string"
          ? repository.description
          : "",
    });
    if (projects.length === config.limit) break;
  }
  if (projects.length === 0)
    throw new Error(
      "No public merged contributions found; keeping the saved contributions",
    );
  return {
    version: 1,
    username: config.username,
    updatedAt: new Date().toISOString(),
    projects,
  };
}

export async function refresh(
  config,
  { file = snapshotPath, ...options } = {},
) {
  try {
    const snapshot = await fetchContributions(config, options);
    let previous;
    try {
      previous = await readJson(file);
    } catch {}
    if (
      validSnapshot(previous, config) &&
      JSON.stringify(previous.projects) === JSON.stringify(snapshot.projects)
    )
      return { changed: false, snapshot: previous };
    // Never truncate the last good snapshot if a request or write fails.
    await writeFile(`${file}.tmp`, `${JSON.stringify(snapshot, null, 2)}\n`);
    await rename(`${file}.tmp`, file);
    return { changed: true, snapshot };
  } catch (error) {
    return { changed: false, error: error.message };
  }
}
