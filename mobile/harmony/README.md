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

## Upstream release history

| iOS TestFlight build | Release workflow                                                         | Upstream source                                                                                  |
| -------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| 0.0.73 (3)           | [46770822905](https://github.com/stablyai/orca/actions/runs/46770822905) | [`8ab71e1412`](https://github.com/stablyai/orca/commit/8ab71e14123a14ad22f23ef282af796ef3a1eaa3) |
| 0.0.73 (2)           | [46648846260](https://github.com/stablyai/orca/actions/runs/46648846260) | [`3e030a6995`](https://github.com/stablyai/orca/commit/3e030a6995190d6cd5ac5dd28f9485a5dd0739a7) |
| 0.0.73 (1)           | [46615567007](https://github.com/stablyai/orca/actions/runs/46615567007) | [`cb4c07a715`](https://github.com/stablyai/orca/commit/cb4c07a7158f0c3e7173543d846de6596ec72a73) |

The table records source integrations. The HarmonyOS package has its own version and build number. Native multi-photo terminal attachments from build 2 still need a HarmonyOS picker.

## Verify on a device

Run `pnpm build:harmony-web` and `timeout 900 pnpm check:changed` from the repository root. To run only the HarmonyOS regression tests while iterating, use the mobile test command.

```sh
ORCA_BACKGROUND_LAUNCH=1 timeout 900 pnpm --dir mobile test harmony --maxWorkers=2
```

With the phone unlocked and USB debugging enabled, use `hdc list targets` to find the device and `hdc -t <target> install -r <signed-hap>` to update the app. Install over the previous build with the same signing identity to exercise migration of an existing single-computer pairing.

Use a separate test installation for the unpaired Home check. On the device, verify QR scan and pasted pairing, switching between two computers, Home tab actions with suitable host data, workspace creation and return navigation, and preference restoration after restarting the app.
