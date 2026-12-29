import {
  createPublicClient,
  createWalletClient,
  custom,
  decodeEventLog,
  defineChain,
  http,
  padHex,
  toHex,
  type Address,
  type EIP1193Provider,
  type Hex,
} from 'viem'
import { registryAbi } from '../../../packages/protocol/src/abi'
import type { Proof } from '../../../packages/protocol/src/verify'
import { verifyProof } from '../../../packages/protocol/src/verify'
export const networks = [
  {
    id: 31337,
    name: 'Local Anvil',
    rpc: import.meta.env.VITE_LOCAL_RPC ?? 'http://127.0.0.1:8545',
  },
  { id: 11155111, name: 'Ethereum Sepolia', rpc: 'https://ethereum-sepolia-rpc.publicnode.com' },
  { id: 84532, name: 'Base Sepolia', rpc: 'https://sepolia.base.org' },
]
export type Network = (typeof networks)[number]
export function clientFor(n: Network) {
  const chain = defineChain({
    id: n.id,
    name: n.name,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [n.rpc] } },
  })
  return createPublicClient({
    chain,
    transport: http(n.rpc, { timeout: 12000, batch: { batchSize: 16, wait: 10 } }),
    batch: { multicall: false },
  })
}
export function walletFor(provider: EIP1193Provider) {
  return createWalletClient({ transport: custom(provider) })
}
export async function loadRound(
  n: Network,
  contract: Address,
  id: bigint,
  blockNumber?: bigint,
  summaryOnly = false,
) {
  const client = clientFor(n)
  if ((await client.getChainId()) !== n.id) throw Error('RPC chain mismatch')
  const block = await client.getBlock({ blockNumber })
  const at = block.number
  const [r, roster, phase, metadata, panel] = await Promise.all([
    client.readContract({
      address: contract,
      abi: registryAbi,
      functionName: 'getRound',
      args: [id],
      blockNumber: at,
    }),
    client.readContract({
      address: contract,
      abi: registryAbi,
      functionName: 'getRoster',
      args: [id],
      blockNumber: at,
    }),
    client.readContract({
      address: contract,
      abi: registryAbi,
      functionName: 'getPhase',
      args: [id],
      blockNumber: at,
    }),
    client.readContract({
      address: contract,
      abi: registryAbi,
      functionName: 'getMetadata',
      args: [id],
      blockNumber: at,
    }),
    client.readContract({
      address: contract,
      abi: registryAbi,
      functionName: 'getSelectedPanel',
      args: [id],
      blockNumber: at,
    }),
  ])
  const participants = []
  for (let i = 0; !summaryOnly && i < roster.length; i += 16) {
    const batch = await Promise.all(
      roster.slice(i, i + 16).map((address) =>
        client.readContract({
          address: contract,
          abi: registryAbi,
          functionName: 'getParticipantState',
          args: [id, address],
          blockNumber: at,
        }),
      ),
    )
    participants.push(
      ...batch.map((p, j) => ({
        address: roster[i + j],
        commitment: p.committed ? p.commitment : null,
        secret: p.revealed ? p.secret : null,
      })),
    )
  }
  const proof: Proof = {
    schemaVersion: 1,
    algorithmVersion: 1,
    config: {
      chainId: String(n.id),
      contract,
      roundId: String(id),
      creator: r.creator,
      createdAt: String(r.createdAt),
      metadataHash: r.metadataHash,
      panelSize: r.panelSize,
      minReveals: r.minReveals,
      commitDeadline: String(r.commitDeadline),
      revealDeadline: String(r.revealDeadline),
    },
    configHash: r.configHash,
    roster: [...roster],
    participants,
    seed: r.seed,
    panel: [...panel],
    block: { number: String(at), hash: block.hash },
    transactions: [],
  }
  return { r, roster: [...roster], phase, proof, block: at, metadata }
}
export async function verifyChain(p: Proof, n: Network) {
  if (String(n.id) !== p.config.chainId) throw Error('Network mismatch')
  if (!p.block) throw Error('Missing block reference')
  const client = clientFor(n)
  const canonical = await client.getBlock({ blockNumber: BigInt(p.block.number) })
  if (canonical.hash !== p.block.hash) throw Error('Block is no longer canonical')
  const logs = await client.getLogs({
    address: p.config.contract,
    fromBlock: BigInt(p.block.number),
    toBlock: BigInt(p.block.number),
  })
  const finalized = logs.some((log) => {
    if (!log.topics[1] || BigInt(log.topics[1]) !== BigInt(p.config.roundId)) return false
    try {
      return (
        decodeEventLog({ abi: registryAbi, data: log.data, topics: log.topics }).eventName ===
        'RoundFinalized'
      )
    } catch {
      return false
    }
  })
  if (!finalized) throw Error('Block does not contain the round finalization event')
  for (const hash of p.transactions) {
    const receipt = await client.getTransactionReceipt({ hash })
    if (
      receipt.status !== 'success' ||
      receipt.blockNumber > BigInt(p.block.number) ||
      !receipt.logs.some(
        (log) =>
          log.address.toLowerCase() === p.config.contract.toLowerCase() &&
          log.topics[1] &&
          BigInt(log.topics[1]) === BigInt(p.config.roundId),
      )
    )
      throw Error('Transaction reference does not belong to this round')
  }
  const state = await loadRound(
    n,
    p.config.contract,
    BigInt(p.config.roundId),
    BigInt(p.block.number),
  )
  if (state.phase !== 3) throw Error('Round is not finalized at this block')
  const norm = (v: unknown) => JSON.stringify(v).toLowerCase()
  for (const k of ['config', 'configHash', 'roster', 'participants', 'seed', 'panel'] as const)
    if (norm(state.proof[k]) !== norm(p[k])) throw Error('On-chain mismatch: ' + k)
  const result = verifyProof(p)
  if (result.status !== 'Mathematically consistent') throw Error('Invalid proof')
  const head = await client.getBlockNumber()
  return head - BigInt(p.block.number) >= 12n
    ? 'Verified against on-chain state'
    : 'Awaiting confirmation'
}
export type Recovery = {
  version: 1
  chainId: string
  contract: Address
  roundId: string
  participant: Address
  secret: Hex
}

/** Resolve creation and finalization blocks using historical state, then attach their transaction hashes. */
export async function exportChainProof(p: Proof, n: Network): Promise<Proof> {
  if (!p.block || String(n.id) !== p.config.chainId) throw Error('Missing matching block context')
  const client = clientFor(n)
  if ((await client.getChainId()) !== n.id) throw Error('RPC chain mismatch')
  const id = BigInt(p.config.roundId),
    contract = p.config.contract
  const snapshot = await client.getBlock({ blockNumber: BigInt(p.block.number) })
  if (snapshot.hash !== p.block.hash) throw Error('Snapshot was reorganized')
  const countAt = async (blockNumber: bigint) => {
    if (!(await client.getBytecode({ address: contract, blockNumber }))) return 0n
    return client.readContract({
      address: contract,
      abi: registryAbi,
      functionName: 'getRoundCount',
      blockNumber,
    })
  }
  let lo = 0n,
    hi = snapshot.number
  while (lo < hi) {
    const mid = (lo + hi) / 2n
    if ((await countAt(mid)) >= id) hi = mid
    else lo = mid + 1n
  }
  const created = lo
  hi = snapshot.number
  while (lo < hi) {
    const mid = (lo + hi) / 2n
    const phase = await client.readContract({
      address: contract,
      abi: registryAbi,
      functionName: 'getPhase',
      args: [id],
      blockNumber: mid,
    })
    if (phase === 3) hi = mid
    else lo = mid + 1n
  }
  const final = await client.getBlock({ blockNumber: lo })
  const phase = await client.readContract({
    address: contract,
    abi: registryAbi,
    functionName: 'getPhase',
    args: [id],
    blockNumber: lo,
  })
  if (phase !== 3) throw Error('Round has not finalized')
  const hashes = new Set<Hex>()
  const roundTopic = padHex(toHex(id), { size: 32 })
  // Every registry event indexes the round ID as its first argument.
  // Bound each request for providers with block-range limits.
  for (let start = created; start <= lo; start += 2000n) {
    const end = start + 1999n < lo ? start + 1999n : lo
    const logs = await client.request({
      method: 'eth_getLogs',
      params: [
        {
          address: contract,
          fromBlock: toHex(start),
          toBlock: toHex(end),
          topics: [null, roundTopic],
        },
      ],
    })
    for (const log of logs) if (log.transactionHash) hashes.add(log.transactionHash)
  }
  return { ...p, block: { number: String(lo), hash: final.hash }, transactions: [...hashes] }
}
