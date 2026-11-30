import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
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
const shellOrigin = 'https://orca.app.local'
const pageOrigin = 'https://orca-mobile.app.local'

async function bundleHarmonyEntry(manifest, staging) {
  const { plugins, alias, define, ...options } = mobileWebAppBuildOptions(manifest.routes)
  await esbuild.build({
    ...options,
    entryPoints: {
      harmony: join(source, 'entry.ts'),
      'page-channel': join(source, 'page-channel.ts')
    },
    entryNames: '[name]',
    outdir: staging,
    format: 'iife',
    splitting: false,
    publicPath: '/',
    write: true,
    plugins: plugins.filter(({ name }) => name !== 'orca-route-manifest'),
    alias: {
      ...alias,
      '@react-native-async-storage/async-storage': join(source, 'shell-storage.ts')
    },
    define: {
      ...define,
      ORCA_HARMONY_BUILD_ID: JSON.stringify(manifest.buildId),
      ORCA_HARMONY_PAGE_ROUTES: JSON.stringify(manifest.routes),
      ORCA_HARMONY_SHELL_ORIGIN: JSON.stringify(shellOrigin),
      ORCA_HARMONY_PAGE_ORIGIN: JSON.stringify(pageOrigin)
    }
  })
}

export async function buildHarmonyAppAssets() {
  const staging = `${outDir}.build`
  const pageBundle = join(staging, 'web-bundle')
  const nativeIcon = join(harmony, 'AppScope/resources/base/media/orca.png')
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
      cp(
        join(root, 'src/renderer/src/assets/fonts/Geist-Variable.woff2'),
        join(staging, 'harmony-geist.woff2')
      )
    ])
    await rm(pageBundle, { recursive: true })
    await mkdir(dirname(nativeIcon), { recursive: true })
    await cp(icon, nativeIcon)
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
