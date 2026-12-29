import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createPublicClient, http, keccak256 } from 'viem'
const [id, name, rpc] = process.argv.slice(2)
if (!['11155111', '84532'].includes(id) || !['sepolia', 'base-sepolia'].includes(name))
  throw Error('Unsupported chain')
const run = () =>
  JSON.parse(readFileSync('contracts/broadcast/Deploy.s.sol/' + id + '/run-latest.json', 'utf8'))
const tx = run().transactions.find(
  (t) => t.contractName === 'VerifiableSortition' && t.transactionType === 'CREATE',
)
if (!tx) throw Error('Deployment transaction missing')
const client = createPublicClient({ transport: http(rpc) })
const receipt = await client.getTransactionReceipt({ hash: tx.hash })
if (receipt.status !== 'success' || !receipt.contractAddress) throw Error('Deployment failed')
const code = await client.getBytecode({
  address: receipt.contractAddress,
  blockNumber: receipt.blockNumber,
})
if (!code) throw Error('No deployed bytecode')
const artifact = {
  address: receipt.contractAddress,
  chainId: Number(id),
  transactionHash: tx.hash,
  blockNumber: String(receipt.blockNumber),
  compiler: '0.8.39',
  bytecodeHash: keccak256(code),
  gitCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  abiVersion: 1,
}
mkdirSync('deployments/' + name, { recursive: true })
writeFileSync('deployments/' + name + '/registry.json', JSON.stringify(artifact, null, 2) + '\n')
