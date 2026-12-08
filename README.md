# karanthepm.github.io

Karan's Art of Living program pages, served at karanrohera.com.

## Layout

- `site/` is the only folder that is published. Every page lives under `/aol` (folder `site/aol/`):
  - `/aol` (the cover) and `/aol/update` (the update page for the adult programs)
  - `/aol/ip` (Intuition Process), with `/aol/ip/update` and `/aol/ip/share`
  - `/aol/hp` (Happiness), `/aol/sahaj` (Sahaj Samadhi) and `/aol/youth` (YES!+ / HPY), each with its `share` page
  - The root `/` has no page (404). The old addresses (`/artofliving`, `/ip`, `/hp`, `/sahaj`, `/youth`, `/shared`) are gone, with no redirects.
- `site/_redirects` holds the clean-link rules (Cloudflare Pages).
- `site/_headers` keeps the karanrohera.pages.dev copy out of search engines (Cloudflare Pages).
- `site/aol/shared/js/config.js` holds the Sheet CSV and save script addresses.
- `apps-script/Code.gs` is the source of the save script. It is deployed by hand in Google Apps Script.
- `tests/` runs with `node --test` (or `npm test`).

See `HANDOFF.md` for hosting, DNS, adding a program, deploys and rollback.

## Batch links

Each batch has its own link: `/aol/<program>/<name>`, for example `/aol/hp/<name>` or `/aol/ip/<name>`.
The older form `/aol/<program>/?batch=<name>` still works.

## Local preview

Point a static server at `site/`, for example:

```
npx serve site
```

Then open the pages under `/aol`, for example http://localhost:3000/aol, http://localhost:3000/aol/hp or
http://localhost:3000/aol/ip.

The pages link to `/aol/ip/share`, `/aol/ip/update` and `/aol/hp/share` (and the other share pages) without `.html`,
so the server must serve `<page>.html` for an extensionless address. `npx serve` does this by default; a
plain server such as `python3 -m http.server` does not, and those links give 404 there.

The local server does not apply `_redirects`, so clean `/aol/<program>/<name>` links only work on Cloudflare.
Locally, use `?batch=<name>` instead.

Sample data instead of the live Sheet:

- Public pages: add `?data=sample` (on `/aol/ip`, `?data=sample11` reads the newer sample file).
- `/aol/update`: `?data=sample&mock=1`.
- `/aol/ip/update`: `?data=sample11&mock=1`.

With the mock, any passcode except `wrong` works and changes are kept in memory only.

## Rule

`site/` is public. Never put a secret in it (passcode, keys, tokens).
