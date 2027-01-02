# titan.tf browser extension (WXT)

Popup with player counts, the busiest live servers, your balances and unread
notifications; a background alarm keeps the toolbar badge in sync.

The popup has the font and the colours of the website. The font is in the
package (`assets/fonts`), its licence too (`public/fonts-license.txt`).

- `bun run dev` / `bun run dev:firefox` — dev build with HMR.
- `bun run build` / `bun run zip` — production build / store package. The
  files for the stores come from the workflow
  [Extension store files](../../.github/workflows/extension-store.yml), not
  from a PC.
- `bun run test` — unit tests (API client, popup data loading, badge text,
  build config, alarm scheduling).
- `bun run e2e` (or `bun run test:e2e:extension` from the root) — the built
  extension in Chromium against a stub API (docs/TESTING.md).

Set `WXT_PUBLIC_SITE_URL` (see `.env.schema`) to the website origin at build
time; the popup reads `/api/*` there with the site's session cookie. A
production build or zip **fails** without it or with a non-https origin
(`WXT_PUBLIC_SITE_URL=https://titan.tf bun run zip`); `wxt` (dev) and
`wxt build --mode development` fall back to `http://localhost:3001`.

Firefox: the manifest carries `browser_specific_settings.gecko` with a fixed
add-on id (`extension@titan.tf`, override with `WXT_FIREFOX_ID` — keep it
identical for every AMO upload) and `data_collection_permissions`: sign-in
data is required (every request carries the titan.tf cookie), crash reports
are optional and only sent when the player allows them. Firefox 140 or newer,
the first that asks the player.

Stores: [`store/LISTING.md`](store/LISTING.md) has the store texts, the reason
for each permission, the privacy answers and the steps only the owner can do.
Change it in the same commit as the permissions or the data the extension
sends. `store/source/README.md` is the build guide for Mozilla's reviewers and
`store/pictures.mjs` takes the store pictures.

The background worker keeps one alarm (`unread-notifications`). It is created
only when missing — MV3 workers restart every wake, and re-creating it moved
the next fire each time — and polls every minute while signed in, every 15
minutes while signed out (the popup restores the minute poll once it sees a
session). Both read `/api/core/viewer/brief`: null when signed out, else only
the name, the balances and the unread count. The Privacy Policy names these
fields; do not switch to an answer with more in it.

Every request sends `X-Hype-Client: extension/<version>` (version from
`package.json`). The popup reads `GET /api/client-versions` and asks the user
to update when this build is below the supported minimum
(`MIN_CLIENT_VERSIONS` in `@hype/contracts/client`). Bump `version` for every
store release.
