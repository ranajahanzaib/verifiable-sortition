# Security analysis

Slither 0.11.6 analyzed the two production contracts with 102 detectors. It reported one timestamp finding: getPhase compares block.timestamp with the two immutable deadlines. This is intentional for phase scheduling; validators can influence boundary timing, so participants should submit early. No high severity finding was reported by the configured run.

Foundry lint also reports bounded-loop reverts, timestamp comparisons, and casts to uint64. Roster validation must reject invalid entries during iteration. The timestamp casts assume timestamps and deadlines fit uint64, a range far beyond practical chain time. The retry limit deliberately reverts on exhaustion.

This analysis is not an independent audit. Review the [threat model](threat-model.md), particularly strategic withholding, Sybil identities and RPC trust.
