# Build the titan.tf extension for Firefox

This archive has the source of the add-on and the parts of its repository
(<https://github.com/titantf/titan>, AGPL-3.0) that the build needs. The
commands below make the same files as the uploaded add-on. Our release
workflow runs them on this archive and compares the result before we upload.

## You need

- Linux, macOS or Windows. We build on Ubuntu 24.04.
- Node.js, the version in `.node-version` or any newer 24.
- Bun 1.4.5: `npm install --global bun@1.4.5`
- An internet connection: the packages come from the npm registry, at the
  exact versions in `bun.lock`.

No account, key or paid tool is needed.

## Build

In the folder with this file:

```sh
bun install --frozen-lockfile --ignore-scripts
WXT_PUBLIC_SITE_URL=https://titan.tf bun run --cwd apps/extension zip:firefox
```

The add-on is then in `apps/extension/.output/firefox-mv2/`, and packed in
`apps/extension/.output/titan-tf-extension-<version>-firefox.zip`.

`--ignore-scripts` leaves out install steps of the website and the server,
which are not in this archive.

## Where things are

| Path | What it is |
| --- | --- |
| `apps/extension/entrypoints/` | The popup (React) and the background script |
| `apps/extension/lib/` | The requests to titan.tf, the alarm, the badge, crash reports |
| `apps/extension/wxt.config.ts`, `lib/build-config.ts` | The manifest |
| `packages/contracts/src/` | Code shared with the website. The add-on uses `client.ts`, `http-client.ts`, `request-id.ts` and `colour-codes.ts` |
| `scripts/supply/notices.ts` | Writes `THIRD_PARTY_NOTICES.txt` into the add-on |

The other `package.json` files are there because `bun.lock` covers the whole
repository. WXT (Vite) bundles and minifies the code; nothing is obfuscated,
and the add-on loads no code from the network.
