# Contributing

Install the toolchain in [docs/toolchain.md](docs/toolchain.md), then run `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm test`, and `pnpm test:contracts`. Run `pnpm test:e2e` with Foundry and Chromium installed.

Changes to protocol encoding require a new version. Never modify V1 semantics after deployment. Regenerate shared vectors with `pnpm exec tsx scripts/vectors.ts` and run both language suites. Regenerate the ABI with `pnpm abi`. Document security implications in the change description.

Run `python3 scripts/scan-secrets.py --history` to check the working tree and
reachable Git history for common credential formats. Review changes for private
information before submitting them. Automated scanning cannot detect every secret.
