import type { Address, Hex } from 'viem'
import { z } from 'zod'
import { commitment, configHash, entropy, select, type Config } from './index'
const addr = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((s) => s as Address)
const bytes = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((s) => s as Hex)
const num = z.string().regex(/^(0|[1-9][0-9]{0,77})$/)
export const proofSchema = z.object({
  schemaVersion: z.literal(1),
  algorithmVersion: z.literal(1),
  config: z.object({
    chainId: num,
    contract: addr,
    roundId: num,
    creator: addr,
    createdAt: num,
    metadataHash: bytes,
    panelSize: z.number().int().min(1).max(32),
    minReveals: z.number().int().min(2).max(128),
    commitDeadline: num,
    revealDeadline: num,
  }),
  configHash: bytes,
  roster: z.array(addr).min(2).max(128),
  participants: z
    .array(z.object({ address: addr, commitment: bytes.nullable(), secret: bytes.nullable() }))
    .max(128),
  seed: bytes,
  panel: z.array(addr).max(32),
  block: z.object({ number: num, hash: bytes }).nullable(),
  transactions: z.array(bytes).max(258),
})
export type Proof = z.infer<typeof proofSchema>
export function verifyProof(input: unknown) {
  const parsed = proofSchema.safeParse(input)
  if (!parsed.success)
    return { status: 'Invalid' as const, checks: [parsed.error.message], draws: [] }
  const p = parsed.data,
    checks: string[] = []
  const check = (ok: boolean, msg: string) => {
    if (!ok) throw Error(msg)
    checks.push(msg)
  }
  try {
    const c: Config = p.config
    check(
      p.roster.every((a, i) => BigInt(a) > 0n && (i === 0 || BigInt(a) > BigInt(p.roster[i - 1]))),
      'Canonical roster',
    )
    check(
      c.panelSize <= p.roster.length &&
        c.minReveals <= p.roster.length &&
        BigInt(c.chainId) > 0n &&
        BigInt(c.roundId) > 0n &&
        BigInt(c.contract) > 0n &&
        BigInt(c.commitDeadline) - BigInt(c.createdAt) >= 60n &&
        BigInt(c.commitDeadline) - BigInt(c.createdAt) <= 2592000n &&
        BigInt(c.revealDeadline) - BigInt(c.commitDeadline) >= 60n &&
        BigInt(c.revealDeadline) - BigInt(c.commitDeadline) <= 2592000n,
      'Valid configuration',
    )
    check(
      configHash(c, p.roster).toLowerCase() === p.configHash.toLowerCase(),
      'Configuration hash',
    )
    check(
      p.participants.length === p.roster.length &&
        p.participants.every((v, i) => v.address.toLowerCase() === p.roster[i].toLowerCase()),
      'Complete ordered participant entries',
    )
    const secrets = new Map<string, Hex>()
    for (const v of p.participants) {
      if (v.secret !== null) {
        if (
          v.commitment === null ||
          commitment(c, p.configHash, v.address, v.secret).toLowerCase() !==
            v.commitment.toLowerCase()
        )
          throw Error('Invalid revealed commitment: ' + v.address)
        secrets.set(v.address.toLowerCase(), v.secret)
      }
    }
    if (secrets.size < c.minReveals)
      return {
        status: 'Incomplete' as const,
        checks: [...checks, 'Reveal threshold not met'],
        draws: [],
      }
    check(true, 'Reveal threshold')
    const e = entropy(p.configHash, p.roster, secrets)
    check(e.seed.toLowerCase() === p.seed.toLowerCase(), 'Entropy seed')
    const s = select(p.roster, c.panelSize, e.seed)
    check(
      s.panel.length === p.panel.length &&
        s.panel.every((a, i) => a.toLowerCase() === p.panel[i].toLowerCase()),
      'Selected panel',
    )
    return { status: 'Mathematically consistent' as const, checks, draws: s.draws }
  } catch (e) {
    return { status: 'Invalid' as const, checks: [...checks, String(e)], draws: [] }
  }
}
