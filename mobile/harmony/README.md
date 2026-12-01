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

## Verify on a device

Run `pnpm build:harmony-web` and `timeout 900 pnpm check:changed` from the repository root. To run only the HarmonyOS regression tests while iterating, use the mobile test command.

```sh
ORCA_BACKGROUND_LAUNCH=1 timeout 900 pnpm --dir mobile test harmony --maxWorkers=2
```

With the phone unlocked and USB debugging enabled, use `hdc list targets` to find the device and `hdc -t <target> install -r <signed-hap>` to update the app. Install over the previous build with the same signing identity to exercise migration of an existing single-computer pairing.

Use a separate test installation for the unpaired Home check. On the device, verify QR scan and pasted pairing, switching between two computers, Home tab actions with suitable host data, workspace creation and return navigation, and preference restoration after restarting the app.
