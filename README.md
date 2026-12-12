# Zachariah Cox’s website

A responsive, dependency-free single-page app for GitHub Pages at
[www.zachariahcox.com](https://www.zachariahcox.com).

## Preview locally

Use Node.js 24 to build the saved contribution snapshot into static HTML:

```sh
node scripts/build.mjs
python3 -m http.server 4173 --directory _site
```

Open http://localhost:4173. No package install is needed. Building does not
contact GitHub; the saved snapshot makes local and offline previews repeatable.
To fetch fresh contributions first:

```sh
node scripts/refresh-contributions.mjs
node scripts/build.mjs
```

`GITHUB_TOKEN` is optional locally. The workflow uses its built-in token.
Credentials are never included in the generated site or browser JavaScript.

## Edit

- `index.html`: content, navigation, and original project fallback cards
- `styles.css`: responsive layout, colors, and reduced-motion support
- `contributions.config.json`: GitHub username, maximum cards, excluded repos and owners
- `data/contributions.json`: last successfully fetched public contributions
- `scripts/`: refresh and static build; `tests/`: Node’s built-in test runner

Everything is on one page, including the introduction, career background, notes, contributions, and featured writing. The site works without browser JavaScript; contribution cards are generated at build time.

## Publish and activate the daily refresh

The publishing method changes from branch-based Pages to a custom workflow:

1. Publish the reviewed source, including `.github/workflows/pages.yml`, to the
   repository’s default branch, currently `gh-pages`.
2. In **Settings → Pages → Build and deployment**, choose **GitHub Actions**.
3. Run **Refresh contributions and publish site** from the Actions tab, or let
   the next push/daily schedule run it. Check that the deployment succeeds.

The workflow runs on pushes to `gh-pages`, manually, and daily at **11:23 UTC**
(6:23 AM Eastern standard time / 7:23 AM Eastern daylight time). GitHub schedules
may be delayed and only run from the default branch. If the default branch is
renamed, update both the push filter and the build job’s branch guard. GitHub
can disable public-repository schedules after 60 days without repository activity;
re-enable the workflow in Actions if that happens.

The workflow tests, refreshes, saves changed contribution data, builds `_site`,
and deploys that directory with `actions/deploy-pages`. The token-generated data
commit does not need to trigger a second build: the same workflow deploys it.
Saving the snapshot needs write access to repository contents; branch protection
must allow this bot update. Deployment uses the `github-pages` environment and
Pages/OIDC permissions. No personal access token or external service is needed.

Only site assets go into the Pages artifact. `CNAME` preserves the custom domain,
and `.nojekyll` keeps the site static. Workflow files in this local checkout are
not an active schedule until they have been published to GitHub.

## Recent open source contributions

The refresh searches public, merged PRs authored by `zachariahcox`, paginates
results, sorts by **merge time**, groups by target repository, and selects the
newest four projects. It excludes `zachariahcox/www`, all repositories owned by `repos-incorporated`, and rechecks repository
visibility. Fewer than four matching projects results in fewer cards. Public
PRs into owned repositories count; reviews, direct commits, GitLab MRs, and
co-authored articles do not. Repository descriptions provide the short snippets.
The PR title and merge date link directly to the contribution; the repository
name and URL link to the project.

A failed/rate-limited request, partial result, or empty result leaves the previous
snapshot untouched. Unchanged results do not create commits. GitHub search caps
at 1,000 results; if that limit is exceeded, keep the saved data rather than
publish an incorrectly ordered subset. With the current contribution history,
the search fits in one page. The generator escapes API text and validates PR
URLs. Missing or invalid snapshot data leaves the original two project cards
in the HTML. There are no browser API calls, runtime dependencies, or spinners.

The SLSA [Source Track Sprint Recap](https://slsa.dev/blog/2025/04/slsa-source-sprint),
co-authored with Andrew McNamara and Tom Hennen, appears in a separate Featured Writing card.
The fallback project cards also include the
[ZSA keyboard utility](https://github.com/zachariahcox/zsa-voyager-default-layer).

Run the meaningful selection, rendering, pagination, and fallback checks with:

```sh
node --test
```

## Featured reading

The evergreen cards under `.notes-grid` link to Markdown in
`zachariahcox/zachariahcox`, which stays the source of truth:

- My expectations as a manager → `docs/humans/expectations.md`
- Making the most of one-on-ones → `docs/humans/1on1.md`
- Books I recommend → `docs/humans/resources.md`

Edit that repository to update the documents. Edit `index.html` only to change
the featured selection, display titles, or summaries.

## Portrait direction

The homepage composition is inspired by https://luzia.framer.website/.
The central name treatment remains until a personal portrait is supplied. The current NVIDIA role appears as an overlay badge inside `.hero-portrait`.
Choose a vertical, chest-up photo around 1600 × 2000 pixels or larger, with soft
natural light, a plain light background, visible shoulders, and space around
the hair. Keep the original for crop and background adjustments.

## Featured writing and the full notes collection

Featured Writing is a separate `.writing-section` with the same card treatment
as Open Source. The SLSA recap links to the original article and includes its
publication date and co-author credit. The second card links to the LinkedIn
profile and is labeled “More on LinkedIn”; it does not claim to be a specific
article or an automatically imported LinkedIn feed.

The homepage does not show the notebook directory row or an off-keyboard blurb.
The complete `docs/humans` collection is linked beside the Notes & recommendations heading as “All leadership notes.”
