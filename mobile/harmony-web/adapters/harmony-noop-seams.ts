import type { RpcClient } from '../../src/transport/rpc/rpc-client-contract'

export function warmUpWebShell(): void {}

export function useHomeSparePage(_hostIds: readonly string[]): void {}

export function subscribeToDesktopNotifications(_client: RpcClient, _hostId: string): () => void {
  return () => {}
}
