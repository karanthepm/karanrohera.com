# Handoff

For whoever maintains this site next. State as of 2026-12-08. No secrets in this file; the passcode lives only in the save script's Script properties.

## Where things live

- **Hosting:** Cloudflare Pages project `karanrohera`, on Karan's builder Cloudflare account.
  - Serves karanrohera.com and www.karanrohera.com. Test address: karanrohera.pages.dev.
  - Builds from branch `clean-links` for now. It switches to `main` at plan Task 7.
  - Output directory `site`, no build command.
  - The Cloudflare GitHub app is installed on this repo only.
- **DNS:** zone `karanrohera.com` on Cloudflare (nameservers abdullah.ns.cloudflare.com, hadlee.ns.cloudflare.com).
  - The domain is registered at Spaceship.
  - DNSSEC is on in Cloudflare, with the DS record at Spaceship.
- **Data:** the Google Sheet "IP Program Automater", on Karan's builder Google account.
  - Tabs: Sheet1 (Intuition), Programs (hp/sahaj/youth batches) and Settings. Each tab is published as CSV.
  - The CSV addresses are in `site/shared/js/config.js` (Programs, Settings, Intuition) and `site/ip/js/settings.js` (Intuition).
- **Save script:** Apps Script bound to that Sheet, source `apps-script/Code.gs`.
  - Deployed as a web app, currently Version 4 (2026-12-08). Its address is `SAVE_URL` in the two files above.
  - Passcode in Script properties → `PASSCODE`. 10 wrong passcodes lock it for 5 minutes. Both are unchanged from earlier versions.

## How to add a program

Use a short lowercase key, for example `abc`. Touch these:

1. `site/shared/js/config.js`: add the key to `PROGRAM_ORDER` and an entry to `PROGRAMS` (copy `sahaj`).
2. `site/abc/index.html` and `site/abc/share.html` (copy `site/sahaj/`).
3. `site/shared/css/abc.css` (copy `sahaj.css`). For the cover tile: `TILE_CLASS` in `site/shared/js/cover.js` and a `.tile.abc` block in `site/shared/css/cover.css`.
4. `site/_redirects`: the `share` and `share.html` lines first, then `/abc/:name` and `/abc/:name/` (copy the sahaj block).
5. Reserved names: add `abc` to `RESERVED_NAMES` in all three places: `apps-script/Code.gs`, `site/shared/js/update.js`, `site/ip/js/settings.js`.
6. `apps-script/Code.gs`: add `abc` to `PROGRAM_KEYS`, then deploy a new version (see below).

Tests that guard this:

- `tests/links.test.js` fails if `_redirects` lacks the share or batch lines for a program in `PROGRAM_ORDER`, or if a top-level file has no explicit lines above `:name`.
- `tests/ip/apps-script.test.js` ("reserved names match the update page's list") fails if the three `RESERVED_NAMES` lists differ.
- `tests/ip/apps-script.test.js` ("the script's PROGRAM_KEYS match the site's PROGRAM_ORDER") fails if `PROGRAM_KEYS` in Code.gs differs from `PROGRAM_ORDER`.

## How deploys work

- **Site:** a push to the production branch redeploys within about a minute. Watch it under Cloudflare Pages → `karanrohera` → Deployments.
- **Save script:** a change to `Code.gs` is not deployed by a push. Paste it into the Apps Script editor, then Deploy → Manage deployments → edit the existing deployment → Version: New version. Use the same deployment, so `SAVE_URL` does not change.

## Rollback

- **Site:** Cloudflare Pages → `karanrohera` → Deployments → pick an earlier deployment → Rollback.
- **Save script:** Deploy → Manage deployments → edit the deployment → pick the earlier version.
- **DNS:** GitHub Pages is the old host. Until plan Task 7 retires it, it still serves the old copy (repo `karanthepm.github.io` branch `main`, and repo `ip`, with `?batch=` links only) to anyone whose resolver has not caught up.

## Known gotchas

- Never point a `_redirects` 200 rule at a `.html` file. Cloudflare's pretty URLs strip `.html` with a 308 back to the clean address, which loops. Rewrite a page to itself (`/ip/share /ip/share 200`).
- Every real top-level file in a program folder needs its explicit lines above that folder's `:name` lines, or `:name` catches it.
- The local preview does not apply `_redirects`; use `?batch=` locally.
- The update page remembers the passcode under the localStorage key `aolprograms-update-passcode`. The name is historical (old `/aolprograms` address); kept so the saved passcode still works.
- Batch link names are locked after the first save. A rename feature is planned.
- `site/` is public. Never put a secret in it.

## Open items

- **Task 7:** after DNS has propagated (check `dig +short A karanrohera.com` shows Cloudflare addresses), retire GitHub Pages, merge `clean-links` → `main`, and switch the Cloudflare production branch to `main`.
- **Rename feature:** rename a batch link in place, with an on-screen warning. Brainstorm paused; no design yet.
- **Intuition batch name:** still `winter-rohini`. Karan to decide whether to rename it.
