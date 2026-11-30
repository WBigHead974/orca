# Orca for HarmonyOS NEXT

The HarmonyOS app packages Orca’s shared mobile screens and runs them in an ArkWeb view. The HarmonyOS shell opens native WebSocket connections and stores each host’s device token in Asset Store. The app uses the same encrypted RPC protocol as Orca on iOS and Android.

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
2. Keep the phone and host on the same network or Tailnet. In Orca on the phone, choose **Scan code** and scan the QR code to pair. To enter the link, choose **Paste code**, paste the link, then confirm with **Pair** on the trust screen.
3. Choose **Pair a computer** on Home to add another host. Pairing the same host again updates its existing entry.
4. Select a computer and open a workspace to view its agent chats or terminal. Use the system Back gesture to return to the workspace list or Home.

HarmonyOS supports multiple hosts reachable by direct connection. Shared mobile screens can copy text to the system clipboard and open web links on the phone. Paste through the keyboard or the system edit menu. Cloud relay, push notifications, voice dictation, and native attachment picking are outside the initial scope.
