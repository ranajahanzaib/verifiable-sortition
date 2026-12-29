import { describe, expect, it } from 'vitest'
import corrupt from '../../../fixtures/proofs/corrupt.json'
import valid from '../../../fixtures/proofs/valid.json'
import vector from '../../../fixtures/test-vectors/v1.json'
import { commitment, configHash, entropy, randomSecret, rosterHash, select } from '../src/index'
import { proofSchema, verifyProof } from '../src/verify'
describe('V1 proof', () => {
  it('generates 32-byte secrets with the platform random source', () => {
    const first = randomSecret()
    const second = randomSecret()
    expect(first).toMatch(/^0x[0-9a-f]{64}$/)
    expect(second).toMatch(/^0x[0-9a-f]{64}$/)
    expect(first).not.toBe(second)
  })
  it('binds commitments to participant, round, chain and deployment', () => {
    const p = proofSchema.parse(valid)
    const secret = p.participants[0].secret!
    const original = commitment(p.config, p.configHash, p.roster[0], secret)
    expect(commitment(p.config, p.configHash, p.roster[1], secret)).not.toBe(original)
    for (const config of [
      { ...p.config, roundId: '2' },
      { ...p.config, chainId: '84532' },
      { ...p.config, contract: p.roster[1] },
    ])
      expect(commitment(config, p.configHash, p.roster[0], secret)).not.toBe(original)
  })
  it('derives entropy independently of map insertion order', () => {
    const p = proofSchema.parse(valid)
    const entries = p.participants
      .filter((v) => v.secret)
      .map((v) => [v.address.toLowerCase(), v.secret!] as const)
    expect(entropy(p.configHash, p.roster, new Map(entries))).toEqual(
      entropy(p.configHash, p.roster, new Map([...entries].reverse())),
    )
  })
  it('matches shared Solidity vectors', () => {
    const p = proofSchema.parse(valid)
    expect(rosterHash(p.roster)).toBe(vector.rosterHash)
    expect(configHash(p.config, p.roster)).toBe(vector.configHash)
    expect(commitment(p.config, p.configHash, p.roster[0], p.participants[0].secret!)).toBe(
      vector.commitment,
    )
    const e = entropy(
      p.configHash,
      p.roster,
      new Map(p.participants.filter((x) => x.secret).map((x) => [x.address, x.secret!])),
    )
    expect(e.accumulators[0]).toBe(vector.initial)
    expect(e.accumulators[2]).toBe(vector.accumulator)
    expect(e.seed).toBe(vector.seed)
    const s = select(p.roster, 2, e.seed)
    expect(s.draws.map((d) => d.hash)).toEqual([vector.draw0, vector.draw1])
    expect(s.panel).toEqual(vector.panel)
  })
  it('rejects tampered proofs and incomplete transcripts', () => {
    expect(verifyProof(valid).status).toBe('Mathematically consistent')
    expect(verifyProof(corrupt).status).toBe('Invalid')
    for (const mutate of [
      (p: typeof valid) => {
        p.participants[0].secret = '0x' + '00'.repeat(32)
      },
      (p: typeof valid) => {
        p.roster.reverse()
      },
      (p: typeof valid) => {
        p.panel.reverse()
      },
      (p: typeof valid) => {
        p.config.panelSize = 1
      },
      (p: typeof valid) => {
        p.participants.pop()
      },
    ]) {
      const p = structuredClone(valid)
      mutate(p)
      expect(verifyProof(p).status).toBe('Invalid')
    }
  })
})
