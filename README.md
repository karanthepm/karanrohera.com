# karanthepm.github.io

Karan's Art of Living program pages, served at karanrohera.com.

## Layout

- `site/` is the only folder that is published. Pages:
  - `/artofliving` (the cover) and `/artofliving/update` (the update page for the adult programs)
  - `/ip` (Intuition Process), with `/ip/update` and `/ip/share`
  - `/hp` (Happiness), `/sahaj` (Sahaj Samadhi) and `/youth` (YES!+ / HPY), each with its `share` page
- `site/_redirects` holds the clean-link rules (Cloudflare Pages).
- `site/_headers` keeps the karanrohera.pages.dev copy out of search engines (Cloudflare Pages).
- `site/shared/js/config.js` holds the Sheet CSV and save script addresses.
- `apps-script/Code.gs` is the source of the save script. It is deployed by hand in Google Apps Script.
- `tests/` runs with `node --test` (or `npm test`).

See `HANDOFF.md` for hosting, DNS, adding a program, deploys and rollback.

## Batch links

Each batch has its own link: `/<program>/<name>`, for example `/hp/<name>` or `/ip/<name>`.
The older form `/<program>/?batch=<name>` still works.

## Local preview

Point a static server at `site/`, for example:

```
npx serve site
```

The pages link to `/ip/share`, `/ip/update` and `/hp/share` (and the other share pages) without `.html`,
so the server must serve `<page>.html` for an extensionless address. `npx serve` does this by default; a
plain server such as `python3 -m http.server` does not, and those links give 404 there.

The local server does not apply `_redirects`, so clean `/<program>/<name>` links only work on Cloudflare.
Locally, use `?batch=<name>` instead.

Sample data instead of the live Sheet:

- Public pages: add `?data=sample` (on `/ip`, `?data=sample11` reads the newer sample file).
- `/artofliving/update`: `?data=sample&mock=1`.
- `/ip/update`: `?data=sample11&mock=1`.

With the mock, any passcode except `wrong` works and changes are kept in memory only.

## Rule

`site/` is public. Never put a secret in it (passcode, keys, tokens).
