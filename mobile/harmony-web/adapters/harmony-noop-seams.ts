import type { RpcClient } from '../../src/transport/rpc/rpc-client-contract'

export function warmUpWebShell(): void {}

export function useHomeSparePage(_hostIds: readonly string[]): void {}

export async function shouldPresentNotificationOptIn(): Promise<boolean> {
  return false
}

export async function shouldPresentSessionViewOptIn(): Promise<boolean> {
  return false
}

// Harmony serves immutable packaged pages with no per-host bundle cache.
export async function deleteHostPageCache(_hostId: string): Promise<void> {}

export async function forgetHostUpdateFailures(_hostId: string): Promise<void> {}

export function subscribeToDesktopNotifications(_client: RpcClient, _hostId: string): () => void {
  return () => {}
}
