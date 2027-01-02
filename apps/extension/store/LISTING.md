# Store pages of the browser extension

What to type into the Chrome Web Store and Firefox Add-ons, and why it is
true. Change it in the same commit as the extension's permissions or the data
it sends: a wrong answer here gets an extension refused or taken down.

The files come from the workflow
[Extension store files](../../../.github/workflows/extension-store.yml), which
is started by hand and publishes nothing:

| Artifact | File | For |
| --- | --- | --- |
| `extension-store-zips` | `titan-tf-extension-<version>-chrome.zip` | Chrome: the package |
| | `titan-tf-extension-<version>-firefox.zip` | Firefox: the package |
| | `titan-tf-extension-<version>-source.zip` | Firefox: the source code |
| `extension-store-pictures` | `popup-light.jpg`, `popup-dark.jpg` (1280x800) | Both: the screenshots |
| | `tile.jpg` (440x280) | Chrome: the small promo tile |

The download from GitHub is a zip around these files. Unpack it once, and
upload the zips inside it as they are.

## Texts for both stores

**Name:** titan.tf

**Summary** (from the manifest, `STORE_SUMMARY` in `lib/build-config.ts`;
Chrome allows 132 characters, Firefox 250):

> Live Titan servers for Team Fortress 2, your titan.tf balances and your unread notifications, in the toolbar.

**Description:**

> See what is happening on titan.tf without opening it. Titan runs community servers for Team Fortress 2, with a market, a forum and an inventory on its website.
>
> In the popup:
>
> - How many players are online, and how many are in a game.
> - The busiest live servers with their region, map and players. Press one to join it through Steam.
> - When you are signed in to titan.tf: your credits, gems, lucky coins and reward tickets, and your unread notifications. The number is also on the toolbar button.
> - Buttons to Servers, Market, Forum and Inventory.
>
> You do not need an account to see the servers. To see your own numbers, sign in with Steam on titan.tf; the extension never sees your Steam password.
>
> What it does with data: the extension talks to titan.tf only and cannot read other sites. Its requests carry your titan.tf sign-in cookie, so the site knows whose numbers to send. It checks for unread notifications every minute while you are signed in and every 15 minutes while you are not. It saves nothing in your browser and has no ads and no analytics. If the popup crashes, it sends titan.tf an error report without your account; Firefox asks you first. Details: https://titan.tf/privacy#extension
>
> Credits, gems and lucky coins are for use on Titan and are not paid out as money.
>
> The source code is public: https://github.com/titantf/titan
>
> titan.tf is not affiliated with or endorsed by Valve. Team Fortress 2 is a trademark of Valve Corporation.

**Language:** English. **Website:** <https://titan.tf>. **Support:**
support@titan.tf. **Privacy policy:** <https://titan.tf/privacy>.

**Category:** Chrome: Entertainment (Chrome's "Games" is for extensions that
are a game). Firefox: Games & Entertainment, and no second one.

**Icon:** in the package; Chrome also asks for it on the page:
`public/icon/128.png`.

## Permissions

These are all of them. Both are used, so there is none to remove.

| Permission | Where the code uses it | Reason to paste |
| --- | --- | --- |
| `alarms` | `lib/alarm.ts`, one alarm named `unread-notifications` | The toolbar button shows the number of unread titan.tf notifications. An alarm wakes the background script to update it, every minute while the user is signed in to titan.tf and every 15 minutes while they are not. |
| `https://titan.tf/*` (host) | `lib/request.ts`, `lib/client-errors.ts` | The popup and the toolbar number show data of titan.tf: the live servers, and the signed-in user's name, balances and unread notifications. The extension asks titan.tf for them with the user's existing session. It asks no other site and puts no script into any page. |

It opens tabs, sets the toolbar number and reads its own version without a
permission. It has no content script, no storage and no optional permission.

The installation prompt says that the extension can read and change data on
titan.tf: that is the browser's text for the host permission. The code only
reads, except for the crash report.

## What the extension sends

All of it goes to `https://titan.tf`.

| Request | When | With it |
| --- | --- | --- |
| `GET /api/servers`, `/api/servers/playercount`, `/api/core/viewer/brief`, `/api/client-versions` | The popup opens, or "Try again" | The titan.tf cookies, the extension's version, a random request id |
| `GET /api/core/viewer/brief` | The alarm, browser start, installation, popup of a signed-in user | The same |
| `POST /api/core/client-errors` | The popup crashes; 5 at most each time it is open. In Firefox only when the user allows it | No cookies. The error's name, text and place in the code, the extension's version, a request id |

`/api/core/viewer/brief` answers with the signed-in user's name, balances and
number of unread notifications, and with nothing else. The privacy policy
names these, so a new field goes in there too.

The website's access log keeps the IP address of every request for 14 days, as
for a visit to the site.

## Chrome: the Privacy tab

**Single purpose:** Show the state of titan.tf in the toolbar: its live Team
Fortress 2 servers and the signed-in user's own balances and unread
notifications.

**Permission reasons:** the table above.

**Remote code:** No, I am not using remote code. Scripts, styles, font and
pictures are in the package.

**Data usage:** tick these three.

| Type | Answer | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | titan.tf answers with the user's name on Titan, and the popup shows it |
| Health information | No | |
| Financial and payment information | No | No card, payment or purchase. The balances are Titan's own credits, gems, coins and tickets |
| Authentication information | Yes | Requests carry the titan.tf session cookie. Chrome's FAQ counts cookies used to sign in |
| Personal communications | No | Only the number of notifications, never their text |
| Location | Yes | The careful answer: the access log keeps the IP address of requests, which tells a rough place. The extension itself asks for no location |
| Web history | No | It cannot see other pages |
| User activity | No | It records no clicks, typing or the like |
| Website content | No | It reads titan.tf's API, not pages the user visits |

There is no type for crash reports. The description and the privacy policy
tell about them.

**Certifications:** all three are true for the code: data is not sold or given
to third parties outside the approved uses, not used for something else than
the single purpose, and not used for credit or lending. The sentence about
Limited Use that Chrome wants on our own website is in
<https://titan.tf/privacy#extension>.

**Mature content:** No.

## Firefox: the add-on page

**Data collection** is in the manifest (`geckoSettings` in
`lib/build-config.ts`), and Firefox shows it at installation:

- Required, `authenticationInfo`: every request carries the titan.tf sign-in
  cookie, also in the background. Mozilla counts data sent to our own site.
- Optional, `technicalAndInteraction`: crash reports. The user switches it on
  or off at installation or later in `about:addons`.

**Add-on id:** `extension@titan.tf`. It can never change after the first
upload. **Firefox:** 140 or newer, desktop only; untick Android, where the
extension was never tried.

**Does it need source code?** Yes, the code is bundled and minified. Upload
the `source.zip`; its README has the build steps, and the workflow has
compared the result with the package.

**Licence:** GNU Affero General Public License v3.0, as the repository. When it
is not in the list, choose the custom licence and paste `LICENSE`.

**Notes for reviewers** (Chrome: the Test instructions tab):

> The server list works without an account: open the popup. To see the account part, press "Sign in with Steam", sign in on titan.tf with any Steam account, which is free, and open the popup again. Nothing in the extension is paid. The extension makes requests to https://titan.tf only. The source is at https://github.com/titantf/titan, folder apps/extension.

## Only the owner can do

1. **Chrome: open a developer account** at
   <https://chrome.google.com/webstore/devconsole>, with a Google account made
   for this: its email cannot be changed later. It must have 2-Step
   Verification. Cost: [US$5, once](https://blog.chromium.org/2020/03/new-developer-dashboard-and.html)
   ([registration](https://developer.chrome.com/docs/webstore/register)).
2. **Chrome: fill in the account**: publisher name, a contact email that gets
   verified, and [trader or non-trader](https://developer.chrome.com/docs/webstore/program-policies/trader-disclosure).
   This is a legal statement. Titan sells Titan+ and gift cards on its website,
   which points to trader. Google then checks the name and contact details and
   shows them to users of the store.
3. **Firefox: open an account** at <https://addons.mozilla.org/developers/>
   and accept the agreement. Mozilla's [submission guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/)
   names no fee.
4. **Read the privacy answers above** and tick the certifications. They are
   statements in the publisher's name.
5. **Upload**: in Chrome the `chrome.zip`, in Firefox the `firefox.zip` and the
   `source.zip`, with the texts and pictures of this page, and send them for
   review. Chrome says [most reviews take a few days, some a few weeks](https://developer.chrome.com/docs/webstore/review-process).

For every later version: raise `version` in `package.json`, start the workflow
again and upload the new files. The stores want a higher version each time.
