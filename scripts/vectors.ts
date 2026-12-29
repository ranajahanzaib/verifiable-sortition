import { writeFileSync } from 'node:fs'
import { type Address, type Hex } from 'viem'
import {
  commitment,
  configHash,
  entropy,
  rosterHash,
  select,
  type Config,
} from '../packages/protocol/src/index'
const a = (n: number) => ('0x' + n.toString(16).padStart(40, '0')) as Address
const b = (n: number) => ('0x' + n.toString(16).padStart(64, '0')) as Hex
const roster = [a(1), a(2), a(3), a(4)]
const config: Config = {
  chainId: '31337',
  contract: a(99),
  roundId: '1',
  creator: a(10),
  createdAt: '1000',
  metadataHash: b(42),
  panelSize: 2,
  minReveals: 2,
  commitDeadline: '1060',
  revealDeadline: '1120',
}
const cfg = configHash(config, roster)
const secrets = new Map([
  [a(1), b(11)],
  [a(2), b(22)],
])
const e = entropy(cfg, roster, secrets),
  s = select(roster, 2, e.seed)
const participants = roster.map((address) => ({
  address,
  secret: secrets.get(address) ?? null,
  commitment: secrets.has(address) ? commitment(config, cfg, address, secrets.get(address)!) : null,
}))
const proof = {
  schemaVersion: 1,
  algorithmVersion: 1,
  config,
  configHash: cfg,
  roster,
  participants,
  seed: e.seed,
  panel: s.panel,
  block: null,
  transactions: [],
}
const vector = {
  rosterHash: rosterHash(roster),
  configHash: cfg,
  commitment: participants[0].commitment,
  initial: e.accumulators[0],
  accumulator: e.accumulators[2],
  seed: e.seed,
  draw0: s.draws[0].hash,
  draw1: s.draws[1].hash,
  panel: s.panel,
}
writeFileSync('fixtures/test-vectors/v1.json', JSON.stringify(vector, null, 2) + '\n')
writeFileSync('fixtures/proofs/valid.json', JSON.stringify(proof, null, 2) + '\n')
writeFileSync(
  'fixtures/proofs/corrupt.json',
  JSON.stringify({ ...proof, seed: b(0) }, null, 2) + '\n',
)
