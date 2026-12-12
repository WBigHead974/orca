import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'
import {
  buildMobileWebAppBundle,
  mobileWebAppBuildOptions
} from './build-mobile-web-app-bundle.mjs'
import { isDirectInvocation } from '../../tool-invocation/script-entry-detection.mjs'

const root = fileURLToPath(new URL('../../../..', import.meta.url))
const mobile = join(root, 'mobile')
const source = join(mobile, 'harmony-web')
const harmony = join(mobile, 'harmony')
const outDir = join(harmony, 'entry/src/main/resources/rawfile/orca')
const icon = join(mobile, 'assets/icon.png')
const splashIcon = join(mobile, 'assets/splash-icon.png')
const shellOrigin = 'https://orca.app.local'
const pageOrigin = 'https://orca-mobile.app.local'
const harmonyAdapters = join(source, 'adapters')

const harmonyAliasTargets = new Map(
  Object.entries({
    'src/transport/rpc/direct-rpc-connect': 'harmony-direct-rpc-connect.ts',
    'src/transport/relay/relay-network': 'harmony-relay-network.ts',
    'src/transport/connection/host-path-memory': 'harmony-host-path-memory.ts',
    'src/host-credentials/host-device-token-store': 'harmony-host-device-token-store.ts',
    'src/host-credentials/pairing-keychain': 'harmony-pairing-keychain.ts',
    'src/device-store/device-store': 'harmony-device-store.ts',
    'src/platform/haptics/haptics': 'harmony-haptics.ts',
    'src/platform/keyboard/keyboard-occlusion': 'harmony-keyboard-source.ts',
    'src/platform/clipboard/clipboard': 'harmony-clipboard.ts',
    'src/platform/external-links/external-link': 'harmony-external-link.ts',
    'src/notifications/mobile-notifications': 'harmony-noop-seams.ts',
    'src/notifications/push-registration/push-token': 'harmony-push-token.ts',
    'src/notifications/delivery-policy/notification-opt-in-gate': 'harmony-noop-seams.ts',
    'src/session/session-view-opt-in-gate': 'harmony-noop-seams.ts',
    'src/home/use-home-spare-page': 'harmony-noop-seams.ts',
    'src/mobile-web-shell/generations/removed-host-shell-cache': 'harmony-noop-seams.ts',
    'modules/orca-mobile-web-shell/src/index': 'harmony-noop-seams.ts',
    'src/app-update/app-update-runtime': 'harmony-app-update.ts'
  }).map(([from, to]) => [join(mobile, from), join(harmonyAdapters, to)])
)

harmonyAliasTargets.set(
  join(mobile, 'src/navigation/use-open-host-stack-route'),
  join(source, 'router/use-open-harmony-host-stack-route.ts')
)
harmonyAliasTargets.set(
  join(mobile, 'app/h/[hostId]/edit'),
  join(mobile, 'app/h/[hostId]/edit.tsx')
)

for (const name of [
  'transport/connection/client-context.tsx',
  'query/orca-query-provider.tsx',
  'navigation/route-handoff.ts',
  'navigation/use-back-claim.ts',
  'host-catalog/host-store.ts',
  'host-catalog/host-removal-lifecycle.ts'
]) {
  harmonyAliasTargets.set(
    join(mobile, 'src', name.replace(/\.tsx?$/, '')),
    join(mobile, 'src', name)
  )
}

function harmonyModulePlugin() {
  return {
    name: 'orca-harmony-module-aliases',
    setup(build) {
      build.onResolve({ filter: /^\./ }, (args) => {
        const redirected = harmonyAliasTargets.get(resolve(args.resolveDir, args.path))
        if (!redirected || redirected === args.importer) {
          return undefined
        }
        return { path: redirected, namespace: 'file', sideEffects: true }
      })
      build.onResolve({ filter: /^react-native-reanimated$/ }, () => ({
        path: join(source, 'reanimated-harmony.mjs')
      }))
      build.onResolve({ filter: /^expo-router$/ }, ({ importer }) =>
        importer && !importer.includes('node_modules')
          ? { path: join(source, 'router/harmony-router.tsx') }
          : undefined
      )
    }
  }
}

async function bundleHarmonyEntry(manifest, staging) {
  const { plugins, alias, define, ...options } = mobileWebAppBuildOptions(manifest.routes)
  const appProfile = await readFile(join(harmony, 'AppScope/app.json5'), 'utf8')
  const appVersion = /^\s*versionName:\s*['"]([\w.+-]+)['"]\s*,?\s*$/m.exec(appProfile)?.[1]
  const appBuild = /^\s*versionCode:\s*(\d+)\s*,?\s*$/m.exec(appProfile)?.[1]
  if (!appVersion || !appBuild) {
    throw new Error('Missing HarmonyOS versionName or versionCode in AppScope/app.json5')
  }
  const harmonyOptions = {
    ...options,
    entryNames: '[name]',
    outdir: staging,
    publicPath: '/',
    write: true,
    plugins: [
      harmonyModulePlugin(),
      ...plugins.filter(({ name }) => name !== 'orca-route-manifest')
    ],
    alias: {
      ...alias,
      'react-native': join(harmonyAdapters, 'harmony-react-native.mjs'),
      '@react-native-async-storage/async-storage': join(source, 'shell-storage.ts')
    },
    define: {
      ...define,
      ORCA_HARMONY_APP_VERSION: JSON.stringify(appVersion),
      ORCA_HARMONY_APP_BUILD: JSON.stringify(Number(appBuild)),
      ORCA_HARMONY_BUILD_ID: JSON.stringify(manifest.buildId),
      ORCA_HARMONY_PAGE_ROUTES: JSON.stringify(manifest.routes),
      ORCA_HARMONY_SHELL_ORIGIN: JSON.stringify(shellOrigin),
      ORCA_HARMONY_PAGE_ORIGIN: JSON.stringify(pageOrigin)
    }
  }
  await Promise.all([
    esbuild.build({
      ...harmonyOptions,
      entryPoints: { harmony: join(source, 'entry.tsx') },
      chunkNames: 'harmony-assets/[hash]',
      assetNames: 'harmony-assets/[hash]'
    }),
    // The iframe loads the channel before its module entry runs.
    esbuild.build({
      ...harmonyOptions,
      entryPoints: { 'page-channel': join(source, 'page-channel.ts') },
      format: 'iife',
      splitting: false
    })
  ])
}

export async function buildHarmonyAppAssets() {
  const staging = `${outDir}.build`
  const pageBundle = join(staging, 'web-bundle')
  const nativeMedia = join(harmony, 'AppScope/resources/base/media')
  await rm(staging, { recursive: true, force: true })
  try {
    const { manifest } = await buildMobileWebAppBundle({ outDir: pageBundle })
    await mkdir(join(staging, 'mobile'), { recursive: true })
    const page = await readFile(join(pageBundle, 'index.html'), 'utf8')
    await Promise.all([
      bundleHarmonyEntry(manifest, staging),
      cp(join(pageBundle, 'assets'), join(staging, 'assets'), { recursive: true }),
      writeFile(
        join(staging, 'mobile/index.html'),
        page.replace('</head>', '<script src="/page-channel.js"></script>\n</head>')
      ),
      cp(join(source, 'index.html'), join(staging, 'index.html')),
      cp(join(source, 'harmony.css'), join(staging, 'harmony.css')),
      cp(icon, join(staging, 'harmony-icon.png')),
      cp(splashIcon, join(staging, 'harmony-splash.png')),
      cp(
        join(root, 'src/renderer/src/assets/fonts/Geist-Variable.woff2'),
        join(staging, 'harmony-geist.woff2')
      )
    ])
    await rm(pageBundle, { recursive: true })
    await mkdir(nativeMedia, { recursive: true })
    await Promise.all([
      cp(icon, join(nativeMedia, 'orca.png')),
      cp(splashIcon, join(nativeMedia, 'orca_splash.png'))
    ])
    await rm(outDir, { recursive: true, force: true })
    await rename(staging, outDir)
    console.log(`[harmony] Packaged ${manifest.assets.length} mobile web assets in ${outDir}`)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

if (isDirectInvocation(import.meta.url, process.argv[1])) {
  await buildHarmonyAppAssets()
}
