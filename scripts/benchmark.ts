import { readFileSync, writeFileSync } from 'node:fs'
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Hex,
} from 'viem'
import { registryAbi } from '../packages/protocol/src/abi'
import { commitment, type Config } from '../packages/protocol/src/index'
const rpc = process.env.LOCAL_RPC_URL ?? 'http://127.0.0.1:8545'
const chain = defineChain({
  id: 31337,
  name: 'Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
})
const client = createPublicClient({ chain, transport: http(rpc) })
const wallet = createWalletClient({ chain, transport: http(rpc) })
if ((await client.getChainId()) !== 31337) throw Error('Local chain only')
const accounts = await wallet.getAddresses()
if (accounts.length < 128) throw Error('Start Anvil with --accounts 128')
const roster = accounts.slice(0, 128).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1))
const artifact = JSON.parse(
  readFileSync('contracts/out/VerifiableSortition.sol/VerifiableSortition.json', 'utf8'),
)
const deployment = await wallet.deployContract({
  account: accounts[0],
  abi: registryAbi,
  bytecode: artifact.bytecode.object as Hex,
})
const dep = await client.waitForTransactionReceipt({ hash: deployment })
if (!dep.contractAddress) throw Error('Deployment failed')
const contract = dep.contractAddress
async function send(
  account: Address,
  functionName: 'createRound' | 'commit' | 'reveal' | 'finalize',
  args: unknown[],
) {
  const tx = await wallet.writeContract({
    account,
    address: contract,
    abi: registryAbi,
    functionName,
    args,
  } as Parameters<typeof wallet.writeContract>[0])
  const receipt = await client.waitForTransactionReceipt({ hash: tx })
  if (receipt.status !== 'success') throw Error(functionName + ' reverted')
  return receipt.gasUsed
}
async function advance(time: number) {
  const res = await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'evm_setNextBlockTimestamp',
      params: [time],
    }),
  })
  const body = (await res.json()) as { error?: { message: string } }
  if (body.error) throw Error(body.error.message)
}
const create = await send(accounts[0], 'createRound', [
  roster,
  '0x' + '00'.repeat(32),
  32,
  128,
  3600,
  3600,
])
const r = await client.readContract({
  address: contract,
  abi: registryAbi,
  functionName: 'getRound',
  args: [1n],
})
const c = { chainId: '31337', contract, roundId: '1' } as Config
const secrets = roster.map((_, i) => ('0x' + (i + 1).toString(16).padStart(64, '0')) as Hex)
const commits: bigint[] = [],
  reveals: bigint[] = []
for (let i = 0; i < 128; i++)
  commits.push(
    await send(roster[i], 'commit', [1n, commitment(c, r.configHash, roster[i], secrets[i])]),
  )
await advance(Number(r.commitDeadline))
for (let i = 0; i < 128; i++) reveals.push(await send(roster[i], 'reveal', [1n, secrets[i]]))
await advance(Number(r.revealDeadline))
const finalize = await send(accounts[0], 'finalize', [1n])
const report = {
  environment: 'Anvil, separate transactions, 128 roster / 128 reveals / 32 seats',
  create: String(create),
  commitMin: String(commits.reduce((a, b) => (a < b ? a : b))),
  commitMax: String(commits.reduce((a, b) => (a > b ? a : b))),
  revealMin: String(reveals.reduce((a, b) => (a < b ? a : b))),
  revealMax: String(reveals.reduce((a, b) => (a > b ? a : b))),
  finalize: String(finalize),
}
writeFileSync('docs/gas-benchmark.json', JSON.stringify(report, null, 2) + '\n')
console.log(report)
