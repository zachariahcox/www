import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  selectProjects,
  fetchContributions,
  refresh,
  validSnapshot,
} from "../scripts/contributions.mjs";
import { renderPage } from "../scripts/build.mjs";

const config = {
  username: "zachariahcox",
  limit: 4,
  excludeRepositories: ["zachariahcox/www"],
};
const pr = (repository, number, mergedAt, title = "A contribution") => ({
  html_url: `https://github.com/${repository}/pull/${number}`,
  title,
  user: { login: "zachariahcox" },
  pull_request: { merged_at: mergedAt },
});
const recent = pr("org/recent", 2, "2026-12-02T00:00:00Z");
const older = pr("org/older", 1, "2026-11-01T00:00:00Z");
const snapshot = {
  version: 1,
  username: config.username,
  projects: selectProjects([recent], config).map((p) => ({
    ...p,
    description: "Useful tools",
  })),
};
const template =
  "before<!-- contributions:start -->fallback<!-- contributions:end -->after";
const response = (body) => ({ ok: true, json: async () => body });

test("uses merge dates, deduplicates projects, excludes the website, unmerged PRs, and other authors", () => {
  const items = [
    older,
    pr("org/recent", 1, "2025-01-01T00:00:00Z"),
    recent,
    pr("zachariahcox/WWW", 4, "2026-12-10T00:00:00Z"),
    pr("org/unmerged", 1, null),
    {
      ...recent,
      html_url: "https://github.com/org/other/pull/4",
      user: { login: "someone-else" },
    },
  ];
  assert.deepEqual(
    selectProjects(items, config).map((p) => p.repository),
    ["org/recent", "org/older"],
  );
});

test("paginates all results before choosing the four newest distinct public repositories", async () => {
  const items = [
    older,
    ...Array.from({ length: 4 }, (_, i) =>
      pr(`org/repo${i}`, i + 1, `2026-12-0${i + 1}T00:00:00Z`),
    ),
  ];
  const calls = [];
  const result = await fetchContributions(config, {
    token: "",
    fetchImpl: async (raw) => {
      const url = new URL(raw);
      calls.push(url.href);
      if (url.pathname === "/search/issues")
        return response({
          total_count: 5,
          incomplete_results: false,
          items:
            url.searchParams.get("page") === "1"
              ? items.slice(0, 2)
              : items.slice(2),
        });
      return response({
        private: false,
        visibility: "public",
        description: "Public project",
      });
    },
  });
  assert.equal(calls.filter((url) => url.includes("/search/issues")).length, 2);
  assert.deepEqual(
    result.projects.map((p) => p.repository),
    ["org/repo3", "org/repo2", "org/repo1", "org/repo0"],
  );
});

test("skips repositories that are no longer public", async () => {
  const result = await fetchContributions(config, {
    token: "",
    fetchImpl: async (raw) => {
      const url = new URL(raw);
      return response(
        url.pathname === "/search/issues"
          ? {
              total_count: 2,
              incomplete_results: false,
              items: [recent, older],
            }
          : {
              private: url.pathname.endsWith("recent"),
              description: "Description",
            },
      );
    },
  });
  assert.deepEqual(
    result.projects.map((p) => p.repository),
    ["org/older"],
  );
});

for (const [name, result] of [
  ["partial", { total_count: 1, incomplete_results: true, items: [recent] }],
  [
    "over search limit",
    { total_count: 1001, incomplete_results: false, items: [recent] },
  ],
  ["empty", { total_count: 0, incomplete_results: false, items: [] }],
]) {
  test(`does not publish ${name} results`, async () =>
    assert.rejects(
      fetchContributions(config, {
        token: "",
        fetchImpl: async () => response(result),
      }),
    ));
}

test("preserves the last snapshot byte for byte on network failure or rate limit", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "contribution-test-"));
  const file = path.join(dir, "data.json");
  try {
    const saved = JSON.stringify(snapshot);
    await writeFile(file, saved);
    for (const fetchImpl of [
      async () => {
        throw new Error("Offline");
      },
      async () => ({ ok: false, status: 403 }),
    ]) {
      assert((await refresh(config, { file, fetchImpl, token: "" })).error);
      assert.equal(await readFile(file, "utf8"), saved);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("escapes API content, links directly to PRs, and rejects unsafe snapshot URLs", () => {
  const unsafeText = structuredClone(snapshot);
  unsafeText.projects[0].pullRequest.title = "<img src=x onerror=alert(1)>";
  unsafeText.projects[0].description = "A & B <script>alert(1)</script>";
  const rendered = renderPage(template, unsafeText, config);
  assert(rendered.includes("&lt;img"));
  assert(!rendered.includes("<script>"));
  assert(rendered.includes("https://github.com/org/recent/pull/2"));
  unsafeText.projects[0].pullRequest.url = "javascript:alert(1)";
  assert.equal(validSnapshot(unsafeText, config), false);
  assert.equal(renderPage(template, unsafeText, config), template);
});

test("missing, empty, or malformed snapshots keep the original cards", () => {
  for (const data of [undefined, {}, { ...snapshot, projects: [] }])
    assert.equal(renderPage(template, data, config), template);
});

test("unchanged contributions do not generate daily commits", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "contribution-test-"));
  const file = path.join(dir, "data.json");
  try {
    await writeFile(file, JSON.stringify(snapshot));
    const result = await refresh(config, {
      file,
      token: "",
      fetchImpl: async (raw) =>
        response(
          new URL(raw).pathname === "/search/issues"
            ? { items: [recent], total_count: 1, incomplete_results: false }
            : { private: false, description: "Useful tools" },
        ),
    });
    assert.equal(result.changed, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("owner exclusions cover every repository, ignore case, and match only the exact owner", () => {
  const excluded = { ...config, excludeOwners: ["repos-incorporated"] };
  const items = [
    pr("repos-incorporated/project-one", 1, "2026-12-10T00:00:00Z"),
    pr("REPOS-INCORPORATED/project-two", 2, "2026-12-09T00:00:00Z"),
    pr("repos-incorporated-other/project", 3, "2026-12-08T00:00:00Z"),
    pr("org/repos-incorporated", 4, "2026-12-07T00:00:00Z"),
    recent,
  ];
  assert.deepEqual(
    selectProjects(items, excluded).map((p) => p.repository),
    [
      "repos-incorporated-other/project",
      "org/repos-incorporated",
      "org/recent",
    ],
  );
});

test("a cached snapshot cannot reintroduce an excluded owner", () => {
  const cached = structuredClone(snapshot);
  cached.projects[0].repository = "Repos-Incorporated/old-project";
  cached.projects[0].pullRequest.url =
    "https://github.com/Repos-Incorporated/old-project/pull/2";
  const excluded = { ...config, excludeOwners: ["repos-incorporated"] };
  assert.equal(validSnapshot(cached, excluded), false);
  assert.equal(renderPage(template, cached, excluded), template);
});

test("does not fetch metadata for excluded owners and backfills from eligible projects", async () => {
  const excluded = { ...config, excludeOwners: ["repos-incorporated"] };
  const calls = [];
  const result = await fetchContributions(excluded, {
    token: "",
    fetchImpl: async (raw) => {
      const url = new URL(raw);
      calls.push(url.pathname);
      if (url.pathname === "/search/issues")
        return response({
          total_count: 2,
          incomplete_results: false,
          items: [
            pr("repos-incorporated/ignored", 1, "2026-12-10T00:00:00Z"),
            recent,
          ],
        });
      return response({ private: false, description: "Eligible project" });
    },
  });
  assert.deepEqual(
    result.projects.map((p) => p.repository),
    ["org/recent"],
  );
  assert(!calls.some((url) => url.includes("repos-incorporated")));
});
