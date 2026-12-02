# Orca for HarmonyOS NEXT

The HarmonyOS app packages Orca’s shared mobile screens and runs them in an ArkWeb view. The HarmonyOS shell opens native WebSocket connections and stores each host’s device token in Asset Store. The app uses the same encrypted RPC protocol as Orca on iOS and Android.

Home includes Feed, Bots, Agents, Usage, and Automations. Feed shows reachable computers and their workspace counts. Long-press a computer to reconnect, disconnect, edit its name or address, view its connection log, or remove it. The **New workspace** button opens the workspace drawer directly with one connected computer and lets you choose a computer when several are connected. The paired host must support the feature for Orca to show its data or actions.

Open **Settings** from Feed to set appearance, language, terminal font and keys, chat text, and link handling. Appearance and language changes also reach open workspace pages. Settings includes host checks, connection logs, and About.

## Build and install

Use Node.js 24, the repository’s pinned pnpm, and DevEco Studio with the HarmonyOS NEXT 5.0.0 SDK (API 12) or a compatible newer SDK. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm -C mobile install --frozen-lockfile
pnpm build:harmony-web
```

Open `mobile/harmony` in DevEco Studio, sync the Hvigor project, and select the `entry` module. Set up signing for your HarmonyOS NEXT device, then build the HAP or use **Run** to install it. Run `pnpm build:harmony-web` after changing the shared mobile screens or the HarmonyOS shell. The generated web files and app icon are excluded from Git.

## Pair with Orca

1. Open **Settings → Mobile** on the Orca host to show its QR code and pairing link. On a headless Orca server, use `orca pair --mobile` with an address reachable by the phone.
2. Choose **Orca Relay** on the host for pairing across networks. For **LAN** pairing, keep the phone and host on the same network or Tailnet. In Orca on the phone, choose **Scan code** and scan the QR code. To enter the link, choose **Paste code**, paste the link, then confirm with **Pair** on the trust screen.
3. Choose **Pair a computer** on Home to add another host. Pairing the same host again updates its existing entry.
4. Select a computer and open a workspace to view its agent chats or terminal. Use the system Back gesture to return to the workspace list or Home.

HarmonyOS supports multiple hosts over LAN, Tailscale, or Orca Relay. Shared mobile screens can copy text to the system clipboard and open web links on the phone. Paste through the keyboard or the system edit menu. Push notifications, voice dictation, and native attachment picking are outside the initial scope.

## Agent Live View

Enable **Settings → Live View → Show agent status** to display running and waiting agent counts in the system capsule and card. Counts come from connected hosts. Orca updates the view while in the foreground, marks it paused when backgrounded, and closes it when the observed activity ends. Updates while HarmonyOS suspends the app require Push Kit integration.

For device testing, [register the device by its app-specific Push Token in AppGallery Connect](https://developer.huawei.com/consumer/cn/doc/doccenter-capabilities/liveview-joint-commission-test). Huawei may take up to 24 hours to activate test access. For release, [request Live View entitlement](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/liveview-rights) for the `PROGRESS` scenario and regenerate the signing profile.

## Needs You widget

The Orca card supports 2×2 and 2×4. The smaller card shows the Needs You count, running count, and last sync time. The larger card has **View all** and up to two sessions waiting for input or approval. Tap a row to open the session, or fall back to the list if its current status cannot be confirmed. In **Settings → Needs You widget**, you can opt in to showing workspace and session names on system surfaces. Names are hidden by default. The widget stores counts, a timestamp, and up to two opaque targets. It has no access to pairing credentials or chat messages.

The widget reuses the mobile Agent catalog and refreshes it once a minute while Orca is visible and a card is installed. It also receives status changes from the existing catalog reads. The last sync is the oldest successful read among paired hosts. A missing, disconnected, or unreadable host makes the summary unknown. Snapshots expire after two minutes and the card checks the timestamp on render and on the visible clock's minute ticks. Form Kit may delay display updates while the card is offscreen. Its 30-minute scheduled callback revalidates the local snapshot. The extension does not contact hosts in the background.

Orca uses `FormExtensionAbility`, `formProvider.updateForm`, and `postCardAction('router')` with API 12-compatible interfaces. Basic provider registration, updates to Orca's own forms, and same-app launches need no additional app permission. The system's card picker controls where the card can be placed and which sizes it offers. [Huawei Form Kit](https://developer.huawei.com/consumer/cn/sdk/form-kit/) · [Configuration](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-ui-widget-configuration) · [Routing](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-ui-widget-event-router) · [Scheduled refresh](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-ui-widget-passive-refresh)

### Widget device acceptance

1. On the desktop, open Orca in the system card picker and add 2×2. On the negative screen, open its card picker and select Orca 2×4 if offered. Check clipping and legibility in both system themes. Record the device, OS and launcher versions, actual add surfaces, and offered sizes.
2. With every host connected and no pending work, check that the card shows `0` and a sync time. Cause pending work on a local or remote host and check the summary, running count, and up to two waiting rows in the wide card.
3. Tap the 2×2 card and **View all** in 2×4. Verify the Needs You list opens on both cold and warm launches. Tap each wide row with a current session, then repeat after resolving one of the sessions or disconnecting its host. Check that a stale target falls back to the list.
4. Check that default rows use generic labels. Turn on **Show workspace and session names** and verify the labels on 2×4. Turn it off and verify that both names disappear. Check with a long session or workspace name.
5. Check an unpaired test installation, disconnect one host while Orca is open, and force stop Orca with a fresh snapshot. Verify that disconnected and expired counts are hidden, including after leaving and reentering the card's host screen. Reopen Orca and verify that a successful read updates the card.
6. Remove both instances and re-add a card. Verify that the new instance updates. Check the provider, installed sizes, rendering, and system refresh management with `hdc shell 'hidumper -s FormMgr -a "-n dev.orca.app"'`.

On a BRA-AL00 running HarmonyOS 7.0.0.111 (API 26), the system picker offered and rendered the 2×2 card on the desktop and the 2×4 card on the negative screen. Both opened the list. Two waiting sessions from a test host opened their respective tabs, including on a cold launch. The wide card showed generic labels with names off and workspace and session names with names on. Stopping the test host fell back to the list from a cached row and cleared its cached counts. After the host came back, reentering the negative screen showed the refreshed rows. An API 12 phone or tablet, a clean unpaired install, large system text, and both color modes remain useful device coverage.

## Verify on a device

Run `pnpm build:harmony-web` and `timeout 900 pnpm check:changed` from the repository root. To run only the HarmonyOS regression tests while iterating, use the mobile test command.

```sh
ORCA_BACKGROUND_LAUNCH=1 timeout 900 pnpm --dir mobile test harmony --maxWorkers=2
```

With the phone unlocked and USB debugging enabled, use `hdc list targets` to find the device and `hdc -t <target> install -r <signed-hap>` to update the app. Install over the previous build with the same signing identity to exercise migration of an existing single-computer pairing.

Use a separate test installation for the unpaired Home check. On the device, verify QR scan and pasted pairing, switching between two computers, Home tab actions with suitable host data, workspace creation and return navigation, and preference restoration after restarting the app.
