import { expect, it } from 'vitest'
import type { HostProfile } from '../../host-catalog/host-profile'
import { skipsDirectEndpoint } from './undialable-direct-endpoint'

it('never dials the phone itself for a Relay code without a direct host address', () => {
  const relay: NonNullable<HostProfile['relay']> = {
    v: 1,
    directorUrl: 'https://relay.example.com',
    cellUrl: 'https://cell.example.com',
    relayHostId: 'abcdefghijklmnop',
    assignmentEpoch: 1,
    e2eeFraming: 2
  }
  expect(skipsDirectEndpoint({ endpoint: 'ws://127.0.0.1:1234', relay })).toBe(true)
  expect(skipsDirectEndpoint({ endpoint: 'ws://192.168.1.4:1234', relay })).toBe(false)
  expect(skipsDirectEndpoint({ endpoint: 'ws://127.0.0.1:1234' })).toBe(false)
})
