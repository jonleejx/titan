# Contributing

1. Read [docs/CONVENTIONS.md](docs/CONVENTIONS.md) (architecture and code
   standards), [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (setup, env files,
   scripts) and [docs/TESTING.md](docs/TESTING.md) (demo data, sessions,
   Playwright).
2. Branch from `main`; open a pull request. Pull requests are squash-merged
   and the branch is deleted after merge (docs/ops/ci.md). [Which file to
   change](#which-file-to-change) lists the common ones.
3. Before pushing: `bun run check`, `bun run check-types`,
   `bun run check:hygiene` and the tests of the packages you touched
   (`bun run test`, or `bun run test:e2e` for UI flows).
4. The required checks are **CI OK** (ci.yml) and **Suites OK** (suites.yml:
   the game and desktop suites). Both must be green.
   `bun install` sets up two Husky hooks: pre-commit (see "File length") and
   pre-push (`bun run check:push`: Biome on the changed files, file length and
   the type check of the touched packages, in seconds). Never push with
   `--no-verify`.
5. Never commit secrets, `.env` files, game server credentials, compiled
   plugins outside `game/vendor/plugins.json`, or third-party binaries (they
   come from `game/vendor/lock.json`). See [SECURITY.md](SECURITY.md).

## Which file to change

Some of our game modes have a repository of their own. Change them there: the
copy here is replaced by theirs.

| You want to change | Repository and file |
| --- | --- |
| A Freak Fortress boss | [Freak-Fortress](https://github.com/titantf/Freak-Fortress/blob/main/CONTRIBUTING.md): `addons/sourcemod/configs/freak_fortress_2/<boss>.cfg` |
| A weapon against the bosses | Freak-Fortress: `addons/sourcemod/configs/x10.vshff2.txt` |
| A weapon of x10 | here: `game/tf/addons/sourcemod/configs/x10.default.txt` |
| A weapon of x100, x1000 or x-1 | [Weapon-Multipliers](https://github.com/titantf/Weapon-Multipliers): `modes/<mode>/configs` |
| A community weapon | [Custom-Weapons](https://github.com/titantf/Custom-Weapons/blob/main/CONTRIBUTING.md): `weapons/<class>/<weapon>.txt` |
| A Slender Fortress boss or setting | [Slender-Fortress](https://github.com/titantf/Slender-Fortress-Modified-Versions/blob/master/CONTRIBUTING.md): `addons/sourcemod/configs/sf2` |
| Zombie Mod | [Zombie-Mod](https://github.com/titantf/Zombie-Mod): `configs/zombiemod.cfg`, or the plugin in `scripting` |
| Bowling | [Bowling](https://github.com/titantf/Bowling): `configs/bowling/maps.cfg`, or the plugin in `scripting` |
| A subtitle of Machine Attacks | [Machine-Attacks-Subtitles](https://github.com/titantf/Machine-Attacks-Subtitles): `Updated/<mission>.cfg`, after `STYLE.md` |
| The maps of a server | here: `game/server/rotations` |
| Another plugin of our servers | here: `game/tf/addons/sourcemod/scripting` |
| The website, its server, the launcher, the phone app | here: `apps/web`, `apps/server`, `apps/desktop`, `apps/native` |
| The documentation | here: `apps/fumadocs/content/docs` |

## Who gets the credit

Everybody whose work is on `main` is in [CONTRIBUTORS.md](CONTRIBUTORS.md), on
[titan.tf/contributors](https://titan.tf/contributors) and in `!credits` in
game: also for an idea, a playtest or a report that led to a change.

- **Merge the pull request as it is** where possible, and correct it in a
  commit after it. The author then is the author of the commit.
- **Taken over in our own commit?** It always has a `Co-authored-by` line for
  everybody whose work is in it. The pre-push check and the workflow
  [Undone work](.github/workflows/undo-check.yml) refuse a commit that names a
  pull request without one (`scripts/ci/credit.ts`). For our own pull request,
  write `Credit: <why nobody is named>`.
- **Work that moves to another repository** keeps its commits with their real
  authors.
- **Somebody new** goes into `packages/contracts/src/contributors.ts`, with a
  public link for every entry. Then run `bun scripts/contributors/write.ts`:
  it makes `CONTRIBUTORS.md` and the list of `!credits`.
- **Only public names and links.** A GitHub name and a Steam account are shown
  together only when that person linked them in public.

## Working on an issue

`status:in-progress` means somebody is working on the issue **right now**.
[Issues being worked on now](https://github.com/titantf/titan/issues?q=is%3Aopen+label%3Astatus%3Ain-progress).

- Put the label on when you start, with a one-line comment: who, and what
  comes first.
- Take it off when you stop, get blocked or finish. Use `status:blocked` with
  the reason when the issue waits on something.
- Merged but not live keeps the label until it is live; then the issue closes
  with proof.
- After 24 hours with no comment, commit, pull request or label change on the
  issue, the label comes off by itself
  ([stale-in-progress.yml](.github/workflows/stale-in-progress.yml)).

## Contributor points

A merged pull request gives its author 3 contributor points on titan.tf, an
issue closed as completed gives 1.

- When a maintainer takes the change onto `main` in their own commit, the pull
  request is closed with the label `landed`. It then counts the same as a
  merged one, once. The commit names the author (see "Who gets the credit").
- No label when the change was already on `main` or was not used.
- `duplicate`, `invalid`, `spam`, `wontfix` and `not planned` always win: an
  item with one of them never counts.

## File length

Every tracked text file stays under **500 lines**. Split a long file by
responsibility: one concern per file, repeated logic in one shared helper,
each type and schema in one place. Never cut a file at a line count.

- **Pre-commit hook**: `.husky/pre-commit` checks the staged version of each
  file you commit and blocks the commit when one is too long.
- **Full check**: `bun run check:lines` checks every tracked file, and
  `bun run check:hygiene` runs the same check, so a commit made without the
  hook still fails the checks.
- **Files that were already long**: they are listed with their line count in
  `scripts/file-lines/baseline.json`. They may shrink but never grow. The hook
  lowers an entry when you shrink its file, moves it when you rename the file
  and drops it once the file is under 500 lines. Never add an entry by hand.
- **Not counted**: lockfiles, generated output, vendored third-party code,
  game data tables (a plugin's `*_data.sp` files included, which may hold
  table declarations only), the old-site archive and the superseded
  `scripting/legacy` plugin tree, as listed with a reason in
  `scripts/file-lines/config.ts`. To change generated output, change its
  generator.
