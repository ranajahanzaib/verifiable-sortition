import { readFileSync } from 'node:fs'
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  keccak256,
  stringToHex,
  type Hex,
} from 'viem'
import { registryAbi } from '../packages/protocol/src/abi'
import { commitment, randomSecret, type Config } from '../packages/protocol/src/index'
import { verifyProof, type Proof } from '../packages/protocol/src/verify'

const rpc = process.env.LOCAL_RPC_URL ?? 'http://127.0.0.1:28547'
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(rpc).hostname))
  throw Error('Walkthrough requires a loopback RPC')
const chain = defineChain({
  id: 31337,
  name: 'Local Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
})
const client = createPublicClient({ chain, transport: http(rpc) })
const wallet = createWalletClient({ chain, transport: http(rpc) })
if ((await client.getChainId()) !== 31337) throw Error('Local Anvil only')
const accounts = (await wallet.getAddresses())
  .slice(0, 3)
  .sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1))
if (accounts.length !== 3) throw Error('Three unlocked development accounts required')
const artifact = JSON.parse(
  readFileSync('contracts/out/VerifiableSortition.sol/VerifiableSortition.json', 'utf8'),
)
const deployment = await wallet.deployContract({
  account: accounts[0],
  abi: registryAbi,
  bytecode: artifact.bytecode.object as Hex,
})
const deployed = await client.waitForTransactionReceipt({ hash: deployment })
if (!deployed.contractAddress) throw Error('Deployment failed')
const contract = deployed.contractAddress
const transactions: Hex[] = []
async function send(
  account: (typeof accounts)[number],
  fn: 'createRound' | 'commit' | 'reveal' | 'finalize',
  args: unknown[],
) {
  const hash = await wallet.writeContract({
    account,
    address: contract,
    abi: registryAbi,
    functionName: fn,
    args,
  } as Parameters<typeof wallet.writeContract>[0])
  const receipt = await client.waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success') throw Error(fn + ' failed')
  transactions.push(hash)
  return receipt
}
async function advance(timestamp: bigint) {
  await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'evm_setNextBlockTimestamp',
      params: [Number(timestamp)],
    }),
  })
  await client.request({ method: 'evm_mine' } as never)
}
const metadataHash = keccak256(stringToHex('Synthetic local walkthrough'))
await send(accounts[0], 'createRound', [accounts, metadataHash, 2, 2, 60, 60])
const round = await client.readContract({
  address: contract,
  abi: registryAbi,
  functionName: 'getRound',
  args: [1n],
})
const config: Config = {
  chainId: '31337',
  contract,
  roundId: '1',
  creator: round.creator,
  createdAt: String(round.createdAt),
  metadataHash,
  panelSize: 2,
  minReveals: 2,
  commitDeadline: String(round.commitDeadline),
  revealDeadline: String(round.revealDeadline),
}
const secrets = accounts.map(() => randomSecret())
const participants = accounts.map((address, i) => ({
  address,
  commitment: commitment(config, round.configHash, address, secrets[i]),
  secret: i < 2 ? secrets[i] : null,
}))
console.log('1. Created round with three eligible participants.')
for (let i = 0; i < 3; i++) await send(accounts[i], 'commit', [1n, participants[i].commitment])
console.log('2. Submitted three commitments.')
await advance(round.commitDeadline)
for (let i = 0; i < 2; i++) await send(accounts[i], 'reveal', [1n, secrets[i]])
console.log('3. Revealed two secrets. One participant withheld.')
await advance(round.revealDeadline)
const final = await send(accounts[2], 'finalize', [1n])
const state = await client.readContract({
  address: contract,
  abi: registryAbi,
  functionName: 'getRound',
  args: [1n],
})
const panel = await client.readContract({
  address: contract,
  abi: registryAbi,
  functionName: 'getSelectedPanel',
  args: [1n],
})
const block = await client.getBlock({ blockNumber: final.blockNumber })
const proof: Proof = {
  schemaVersion: 1,
  algorithmVersion: 1,
  config,
  configHash: state.configHash,
  roster: accounts,
  participants,
  seed: state.seed,
  panel: [...panel],
  block: { number: String(block.number), hash: block.hash },
  transactions,
}
const result = verifyProof(proof)
if (result.status !== 'Mathematically consistent') throw Error(result.checks.join('\n'))
console.log('4. Finalized and independently verified:', result.status)
console.log('Selected panel:', panel.join(', '))
