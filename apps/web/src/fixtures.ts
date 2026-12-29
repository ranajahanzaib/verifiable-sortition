import { keccak256, stringToHex, type Address, type Hex } from 'viem'
import {
  commitment,
  configHash,
  entropy,
  select,
  type Config,
} from '../../../packages/protocol/src/index'
import type { Proof } from '../../../packages/protocol/src/verify'
export type DisplayRound = {
  id: string
  name: string
  purpose: string
  phase: number
  roster: Address[]
  commits: number
  reveals: number
  panelSize: number
  deadline: number
  proof: Proof
  demo: boolean
}
const address = (i: number) => ('0x' + i.toString(16).padStart(40, '0')) as Address
export function fixtures(): DisplayRound[] {
  const now = Math.floor(Date.now() / 1000)
  return [
    [
      'Community Advisory Panel',
      'A representative panel for community proposals.',
      24,
      5,
      1,
      21,
      14,
    ],
    [
      'Open Source Maintainer Committee',
      'A rotating committee for project governance.',
      18,
      4,
      0,
      11,
      0,
    ],
    ['Neighborhood Planning Assembly', 'A neighborhood planning working group.', 32, 7, 3, 32, 29],
    ['Research Participant Panel', 'A panel for community research.', 12, 3, 4, 8, 4],
  ].map((v, i) => {
    const [name, purpose, n, k, phase, commits, reveals] = v as [
      string,
      string,
      number,
      number,
      number,
      number,
      number,
    ]
    const roster = Array.from({ length: n }, (_, j) => address(100 + i * 100 + j))
    const config: Config = {
      chainId: '31337',
      contract: address(999),
      roundId: String(i + 1),
      creator: address(90),
      createdAt: '1700000000',
      metadataHash: keccak256(stringToHex(name)),
      panelSize: k,
      minReveals: Math.min(n, 5),
      commitDeadline: '1700003600',
      revealDeadline: '1700007200',
    }
    const cfg = configHash(config, roster)
    const secrets = roster.map((_, j) => keccak256(stringToHex('SYNTHETIC:' + i + ':' + j)) as Hex)
    const participants = roster.map((address, j) => ({
      address,
      commitment: j < commits ? commitment(config, cfg, address, secrets[j]) : null,
      secret: j < reveals ? secrets[j] : null,
    }))
    const e = entropy(
      cfg,
      roster,
      new Map(
        participants.filter((p) => p.secret).map((p) => [p.address.toLowerCase(), p.secret!]),
      ),
    )
    const proof: Proof = {
      schemaVersion: 1,
      algorithmVersion: 1,
      config,
      configHash: cfg,
      roster,
      participants,
      seed: e.seed,
      panel: phase === 3 ? select(roster, k, e.seed).panel : [],
      block: null,
      transactions: [],
    }
    return {
      id: String(i + 1),
      name,
      purpose,
      phase,
      roster,
      commits,
      reveals,
      panelSize: k,
      deadline: now + (i + 1) * 86400 + 3600,
      proof,
      demo: true,
    }
  })
}
