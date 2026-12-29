import { encodeAbiParameters, keccak256, stringToHex, type Address, type Hex } from 'viem'

export const domain = (name: string) => keccak256(stringToHex('SORTITION_' + name + '_V1'))
export function hash(types: readonly { type: string }[], values: readonly unknown[]): Hex {
  return keccak256(encodeAbiParameters(types, values))
}
const b = { type: 'bytes32' },
  u = { type: 'uint256' },
  a = { type: 'address' }
export const rosterHash = (roster: Address[]) =>
  hash([b, { type: 'address[]' }], [domain('ROSTER'), roster])
export interface Config {
  chainId: string
  contract: Address
  roundId: string
  creator: Address
  createdAt: string
  metadataHash: Hex
  panelSize: number
  minReveals: number
  commitDeadline: string
  revealDeadline: string
}
export function configHash(c: Config, roster: Address[]) {
  return hash(
    [
      b,
      u,
      a,
      u,
      a,
      { type: 'uint64' },
      b,
      b,
      { type: 'uint16' },
      { type: 'uint16' },
      { type: 'uint64' },
      { type: 'uint64' },
    ],
    [
      domain('CONFIG'),
      BigInt(c.chainId),
      c.contract,
      BigInt(c.roundId),
      c.creator,
      BigInt(c.createdAt),
      c.metadataHash,
      rosterHash(roster),
      c.panelSize,
      c.minReveals,
      BigInt(c.commitDeadline),
      BigInt(c.revealDeadline),
    ],
  )
}
export function commitment(c: Config, cfg: Hex, participant: Address, secret: Hex) {
  return hash(
    [b, u, a, u, a, b, b],
    [domain('COMMIT'), BigInt(c.chainId), c.contract, BigInt(c.roundId), participant, cfg, secret],
  )
}
export function entropy(cfg: Hex, roster: Address[], secrets: Map<string, Hex>) {
  let acc = hash([b, b], [domain('INIT'), cfg]),
    count = 0
  const accumulators: Hex[] = [acc]
  for (const addr of roster) {
    const secret = secrets.get(addr.toLowerCase())
    if (secret !== undefined) {
      acc = hash([b, b, a, b], [domain('REVEAL'), acc, addr, secret])
      accumulators.push(acc)
      count++
    }
  }
  return { seed: hash([b, b, u], [domain('SEED'), acc, BigInt(count)]), accumulators, count }
}
export function select(roster: Address[], size: number, seed: Hex) {
  const pool = [...roster],
    panel: Address[] = [],
    draws: { index: number; hash: Hex; offset: number }[] = []
  for (let i = 0; i < size; i++) {
    const bound = BigInt(pool.length - i),
      rem = (1n << 256n) % bound
    let found = false
    for (let retry = 0; retry < 8; retry++) {
      const h = hash([b, b, u, u], [domain('DRAW'), seed, BigInt(i), BigInt(retry)]),
        x = BigInt(h)
      if (x > (1n << 256n) - 1n - rem) continue
      const offset = Number(x % bound),
        j = i + offset
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
      panel.push(pool[i])
      draws.push({ index: j, hash: h, offset })
      found = true
      break
    }
    if (!found) throw Error('Draw retry limit exhausted')
  }
  return { panel, draws }
}
export const randomSecret = (): Hex =>
  ('0x' +
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
      x.toString(16).padStart(2, '0'),
    ).join('')) as Hex
