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
- **Interest form:** one shared Google Form for every program. Its public link is `INTEREST_FORM_URL`.
  - The question "Which program?" is `entry.1369917823`. `INTEREST_ENTRY` and `INTEREST_CHOICES` are in `site/aol/shared/js/config.js`.
  - The choices must match the form character for character: 'Intuition Process', 'Happiness Program', 'Sahaj Samadhi Meditation', 'Youth'.
  - Branching in the form: Intuition → Child details section. The others → About you (Age).
  - A Settings `interest_form` override is used as-is (no pre-fill).
- **Data:** the Google Sheet "IP Program Automater", on Karan's builder Google account.
  - Tabs: Sheet1 (Intuition), Programs (hp/sahaj/youth batches) and Settings. Each tab is published as CSV.
  - The CSV addresses are in `site/aol/shared/js/config.js` (Programs, Settings, Intuition) and `site/aol/ip/js/settings.js` (Intuition).
- **Save script:** Apps Script bound to that Sheet, source `apps-script/Code.gs`.
  - Deployed as a web app, currently Version 5 (deployed 2026-12-08). Rollback = Version 4. Its address is `SAVE_URL` in the two files above.
  - Version 5 adds rename: an `update` request with `newName` renames the batch. A true rename replies `{ ok: true, ..., batch: <newName> }`. Version 4 ignores `newName` and replies ok without `batch`; both update pages then say the link name was not changed.
  - Passcode in Script properties → `PASSCODE`. 10 wrong passcodes lock it for 5 minutes. Both are unchanged from earlier versions.

## How to add a program

Use a short lowercase key, for example `abc`. Its pages live at `/aol/abc`. Touch these:

1. `site/aol/shared/js/config.js`: add the key to `PROGRAM_ORDER` and an entry to `PROGRAMS` (copy `sahaj`; its `path` is `/aol/abc/`).
2. `site/aol/abc/index.html` and `site/aol/abc/share.html` (copy `site/aol/sahaj/`). Every absolute path in them starts with `/aol/`.
3. `site/aol/shared/css/abc.css` (copy `sahaj.css`). For the cover tile: `TILE_CLASS` in `site/aol/shared/js/cover.js` and a `.tile.abc` block in `site/aol/shared/css/cover.css`.
4. `site/aol/shared/js/message.js`: `buildMessage` sends any key it does not know to the Happiness heading. Give the new program its own heading or text branch, and add its expected text to `tests/message.test.js`.
5. `site/aol/shared/js/program-page.js`, `renderHero` (around lines 155-168): add a branch only if the program has a special hero (as `youth` and `sahaj` do). Otherwise the standard title and "who" line are used.
6. Sample rows: add `abc` rows to `site/aol/shared/sample/programs.csv` and `site/aol/shared/sample/settings.csv`, so `?data=sample` and the update page mock show the program.
7. `site/_redirects`: the `share`, `share.html` and `share/` lines first, then `/aol/abc/:name` and `/aol/abc/:name/` (copy the sahaj block).
8. Reserved names: add `abc` to `RESERVED_NAMES` in all three places: `apps-script/Code.gs`, `site/aol/shared/js/update.js`, `site/aol/ip/js/settings.js`.
9. `apps-script/Code.gs`: add `abc` to `PROGRAM_KEYS`, then deploy a new version (see below).
10. Interest form: add `abc` to `INTEREST_CHOICES` in `site/aol/shared/js/config.js`, AND add the same choice (plus its branching) to the Google Form. Otherwise the "Register your interest" button pre-fills nothing.

Tests that guard this:

- `tests/links.test.js` fails if `_redirects` lacks the share or batch lines for a program in `PROGRAM_ORDER`, or if a top-level file has no explicit lines above `:name` (a page needs its clean, `.html` and trailing-slash lines). It also fails if a file under `site/aol/` uses a root path outside `/aol` (for example `/shared/` instead of `/aol/shared/`).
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

- Never point a `_redirects` 200 rule at a `.html` file. Cloudflare's pretty URLs strip `.html` with a 308 back to the clean address, which loops. Rewrite a page to itself (`/aol/ip/share /aol/ip/share 200`).
- Every real top-level file in a program folder needs its explicit lines above that folder's `:name` lines, or `:name` catches it.
- The local preview does not apply `_redirects`; use `?batch=` locally. Open the pages under `/aol` (for example http://localhost:3000/aol with `npx serve site`).
- Every page lives under `/aol` since 2026-12-08. The old addresses (`/artofliving`, `/ip`, `/hp`, `/sahaj`, `/youth`, `/shared`) were dropped without redirects, and the root `/` stays 404.
- The update page remembers the passcode under the localStorage key `aolprograms-update-passcode`. The name is historical (old `/aolprograms` address); kept so the saved passcode still works.
- **Rename a batch link:** Edit → change the link name → an on-page warning → one request with the name and any field changes. The script saves all of it or nothing.
  - The old link keeps serving for about 5 minutes from Google's cached CSV. The new parents' page may say "couldn't find" for about 5 minutes.
  - If the reply is lost and you retry, the script says "No running batch has this link name". The rename went through; reload to see the new name.
  - A hand-edited, un-normalised name in the Sheet counts as a rename on any save (the page sends the normalised name).
  - After the first real rename, reload the update page to confirm the new name is listed.
- `site/` is public. Never put a secret in it.
- **Before adding a root `index.html` (the future portfolio), also add `site/404.html`.** Without it, Cloudflare Pages treats the site as a single-page app and serves the root page with 200 for every unknown address. That breaks the pages' "couldn't find" behaviour and real 404s.
- **karanrohera.pages.dev is a public copy of the site.** `site/_headers` sends `X-Robots-Tag: noindex` for that host only, to keep it out of search engines. Keep that file when you change hosting settings.

## Open items

- **Task 7:** after DNS has propagated (check `dig +short A karanrohera.com` shows Cloudflare addresses), retire GitHub Pages, merge `clean-links` → `main`, and switch the Cloudflare production branch to `main`.
- **Rename feature:** done (save script Version 5, both update pages).
- **Intuition batch name:** still `winter-rohini`. Karan to decide whether to rename it.
