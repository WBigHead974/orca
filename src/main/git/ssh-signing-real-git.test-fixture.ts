import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

/** Signs with a throwaway SSH key, since real-Git tests cannot assume GnuPG. */
export function configureSshSigning(repoPath: string): void {
  const keyPath = join(repoPath, '.git', 'orca-test-signing-key')
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', keyPath], { cwd: repoPath })
  const setConfig = (key: string, value: string): void => {
    execFileSync('git', ['config', key, value], { cwd: repoPath, stdio: 'ignore' })
  }
  setConfig('gpg.format', 'ssh')
  // Pin the default signer so a global gpg.ssh.program (e.g. op-ssh-sign) cannot take over.
  setConfig('gpg.ssh.program', 'ssh-keygen')
  setConfig('user.signingkey', keyPath)
}
