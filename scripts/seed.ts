import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  keccak256,
  stringToHex,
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
async function rpcCall(method: string, params: unknown[] = []) {
  const r = await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const j = (await r.json()) as { error?: { message: string }; result: unknown }
  if (j.error) throw Error(j.error.message)
  return j.result
}
if ((await client.getChainId()) !== 31337) throw Error('Local Anvil only')
const accounts = await wallet.getAddresses()
if (accounts.length < 5) throw Error('Five unlocked local accounts required')
const roster = accounts.slice(0, 5).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1))
const artifact = JSON.parse(
  readFileSync('contracts/out/VerifiableSortition.sol/VerifiableSortition.json', 'utf8'),
)
const deploy = await wallet.deployContract({
  account: accounts[0],
  abi: registryAbi,
  bytecode: artifact.bytecode.object as Hex,
})
const receipt = await client.waitForTransactionReceipt({ hash: deploy })
if (!receipt.contractAddress) throw Error('Deployment failed')
const contract = receipt.contractAddress
async function send(
  account: Address,
  fn: 'createRound' | 'createRoundWithMetadata' | 'commit' | 'reveal' | 'finalize',
  args: unknown[],
) {
  const hash = await wallet.writeContract({
    account,
    address: contract,
    abi: registryAbi,
    functionName: fn,
    args,
  } as Parameters<typeof wallet.writeContract>[0])
  const r = await client.waitForTransactionReceipt({ hash })
  if (r.status !== 'success') throw Error('Transaction reverted')
  return r
}
const names = [
  'Community Advisory Panel',
  'Open Source Maintainer Committee',
  'Neighborhood Planning Assembly',
  'Research Participant Panel',
  'Civic Research Council',
  'Civic Review Assembly',
]
const secrets: Record<number, Hex[]> = {}
for (let i = 0; i < names.length; i++) {
  await send(accounts[0], 'createRoundWithMetadata', [
    roster,
    JSON.stringify({ name: names[i], purpose: 'Local Anvil demonstration' }),
    3,
    3,
    i < 2 ? 60 : i === 2 ? 3600 : 60,
    i === 3 ? 3600 : 60,
  ])
}
for (let id = 1; id <= names.length; id++) {
  const r = await client.readContract({
    address: contract,
    abi: registryAbi,
    functionName: 'getRound',
    args: [BigInt(id)],
  })
  const c = { chainId: '31337', contract, roundId: String(id) } as Config
  secrets[id] = []
  for (let j = 0; j < (id === 2 ? 2 : id === 5 ? 5 : 4); j++) {
    const secret = keccak256(stringToHex('LOCAL DEVELOPMENT ONLY ' + id + ' ' + j))
    secrets[id].push(secret)
    await send(roster[j], 'commit', [BigInt(id), commitment(c, r.configHash, roster[j], secret)])
  }
}
const first = await client.readContract({
  address: contract,
  abi: registryAbi,
  functionName: 'getRound',
  args: [6n],
})
await rpcCall('evm_setNextBlockTimestamp', [Number(first.commitDeadline) + 2])
await rpcCall('evm_mine')
for (let j = 0; j < 3; j++) await send(roster[j], 'reveal', [1n, secrets[1][j]])
for (let j = 0; j < 2; j++) await send(roster[j], 'reveal', [2n, secrets[2][j]])
for (let j = 0; j < 5; j++) await send(roster[j], 'reveal', [5n, secrets[5][j]])
for (let j = 0; j < 3; j++) await send(roster[j], 'reveal', [6n, secrets[6][j]])
await rpcCall('evm_setNextBlockTimestamp', [Number(first.revealDeadline) + 3])
await rpcCall('evm_mine')
await send(accounts[0], 'finalize', [1n])
await send(accounts[0], 'finalize', [2n])
await send(accounts[0], 'finalize', [5n])
mkdirSync('deployments/local', { recursive: true })
writeFileSync(
  'deployments/local/registry.json',
  JSON.stringify(
    {
      address: contract,
      chainId: 31337,
      transactionHash: deploy,
      blockNumber: String(receipt.blockNumber),
      compiler: '0.8.39',
      bytecodeHash: keccak256((await client.getBytecode({ address: contract }))!),
      abiVersion: 1,
    },
    null,
    2,
  ) + '\n',
)
console.log('Local registry:', contract)
