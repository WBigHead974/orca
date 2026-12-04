import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { batchPaths } from '../../ci/main-push-lint/oxlint-batches.mjs'
import { resolvePullRequestDiffBase } from '../../git/pr-diff-base/git-pull-request-diff-base.mjs'

const SOURCE_FILE_PATTERN = /\.(?:[cm]?[jt]sx?)$/
const ROOT_CODE_QUALITY_IGNORED_PREFIXES = ['cloud/']

export function parseAddedLineRanges(diff) {
  const ranges = []
  const hunkPattern = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/
  for (const line of diff.split(/\r?\n/)) {
    const match = hunkPattern.exec(line)
    if (!match) {
      continue
    }
    const start = Number.parseInt(match[1], 10)
    const count = match[2] === undefined ? 1 : Number.parseInt(match[2], 10)
    if (count > 0) {
      ranges.push({ start, end: start + count - 1 })
    }
  }
  return ranges
}

function runGit(root, args, options = {}) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: options.encoding ?? 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
}

function splitNullDelimited(output) {
  return output.split('\0').filter(Boolean)
}

export function isRootCodeQualityPath(file) {
  return !ROOT_CODE_QUALITY_IGNORED_PREFIXES.some((prefix) => file.startsWith(prefix))
}

function resolveBase(root, requestedBase) {
  for (const candidate of [
    requestedBase,
    process.env.ORCA_CODE_QUALITY_BASE,
    'origin/main',
    'main'
  ]) {
    if (!candidate) {
      continue
    }
    const result = spawnSync('git', ['rev-parse', '--verify', `${candidate}^{commit}`], {
      cwd: root,
      stdio: 'ignore'
    })
    if (result.status === 0) {
      return candidate
    }
  }
  throw new Error('Pass the pull request base SHA or make origin/main available locally.')
}

function canReadBatchedPatches(root) {
  if (process.env.GIT_EXTERNAL_DIFF) {
    return false
  }
  return (
    spawnSync('git', ['config', '--get-regexp', '^diff\\.(external|.+\\.command)$'], {
      cwd: root,
      stdio: 'ignore'
    }).status === 1
  )
}

function readBatchedPatchRanges(root, base, files) {
  let patch
  try {
    patch = runGit(root, [
      '--literal-pathspecs',
      'diff',
      '--no-renames',
      '--unified=0',
      '--no-color',
      '--no-prefix',
      base,
      '--',
      ...files
    ])
  } catch {
    return null
  }
  // Fall back on paths or diff headers Git renders outside the ordinary patch format.
  const byHeader = new Map(files.map((file) => [`diff --git ${file} ${file}`, file]))
  const rangesByFile = new Map()
  for (const section of patch.split(/\n(?=diff --git )/)) {
    const file = byHeader.get(section.slice(0, section.indexOf('\n')).replace(/\r$/, ''))
    if (!file) {
      return null
    }
    const ranges = parseAddedLineRanges(section)
    rangesByFile.set(file, [...(rangesByFile.get(file) ?? []), ...ranges])
  }
  return rangesByFile.size === files.length ? rangesByFile : null
}

export function collectAddedLineRanges(
  root,
  requestedBase,
  { includePath = (file) => isRootCodeQualityPath(file) && SOURCE_FILE_PATTERN.test(file) } = {}
) {
  // PR checkout HEAD is the merge commit: first parent identifies base without shallow-clone missing payload ancestry.
  // Local branch tips still need merge-base to isolate their changes.
  const comparisonBase =
    resolvePullRequestDiffBase(root, null) ??
    runGit(root, ['merge-base', resolveBase(root, requestedBase), 'HEAD']).trim()
  const changedEntries = splitNullDelimited(
    runGit(root, ['diff', '--name-status', '--find-renames', '-z', comparisonBase, '--'])
  )
  const changedFiles = []
  const renamedSources = new Map()
  const movedDestinations = new Set()
  for (let index = 0; index < changedEntries.length;) {
    const status = changedEntries[index++]
    const source = changedEntries[index++]
    if (status.startsWith('R') || status.startsWith('C')) {
      const destination = changedEntries[index++]
      changedFiles.push(destination)
      movedDestinations.add(destination)
      if (status.startsWith('R') && includePath(source)) {
        renamedSources.set(destination, source)
      }
    } else if (status !== 'D') {
      changedFiles.push(source)
    }
  }
  const untrackedFiles = splitNullDelimited(
    runGit(root, ['ls-files', '--others', '--exclude-standard', '-z'])
  )
  const rangesByFile = new Map()

  const included = changedFiles.filter(
    (file) => includePath(file) && existsSync(path.join(root, file))
  )
  const batchedRanges = new Map()
  if (canReadBatchedPatches(root)) {
    const paths = included.filter((file) => !movedDestinations.has(file) && /^[\w./-]+$/.test(file))
    for (const batch of batchPaths(paths)) {
      for (const [file, ranges] of readBatchedPatchRanges(root, comparisonBase, batch) ?? []) {
        batchedRanges.set(file, ranges)
      }
    }
  }
  for (const file of included) {
    const batched = batchedRanges.get(file)
    if (batched) {
      if (batched.length > 0) {
        rangesByFile.set(file, batched)
      }
      continue
    }
    const source = renamedSources.get(file)
    const paths = source ? [source, file] : [file]
    const diff = runGit(root, [
      '--literal-pathspecs',
      'diff',
      '--find-renames',
      '--unified=0',
      '--no-color',
      comparisonBase,
      '--',
      ...paths
    ])
    const ranges = parseAddedLineRanges(diff)
    if (ranges.length > 0) {
      rangesByFile.set(file, ranges)
    }
  }

  for (const file of untrackedFiles) {
    const absolutePath = path.join(root, file)
    if (!includePath(file) || !existsSync(absolutePath)) {
      continue
    }
    const lineCount = readFileSync(absolutePath, 'utf8').split(/\r?\n/).length
    rangesByFile.set(file, [{ start: 1, end: lineCount }])
  }
  return { comparisonBase, rangesByFile }
}

export function collectChangedBaseSourcePaths(root, comparisonBase) {
  return splitNullDelimited(
    runGit(root, ['diff', '--name-only', '--no-renames', '-z', comparisonBase, '--'])
  ).filter((file) => SOURCE_FILE_PATTERN.test(file))
}
