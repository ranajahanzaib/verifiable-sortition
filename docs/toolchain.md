# Toolchain

- Solidity 0.8.39: [release](https://www.soliditylang.org/blog/2026/11/19/solidity-0.8.39-release-announcement/)
- Foundry 1.11.0: [release](https://github.com/foundry-rs/foundry/releases/tag/v1.11.0), revision a85487150c92bfc121bd8e574288c60373253c0c
- forge-std 1.18.0: [revision](https://github.com/foundry-rs/forge-std/tree/429be6ed31a005436cf769b5919680a53d3cefac), vendored
- Slither 0.11.6: [release](https://github.com/crytic/slither/releases/tag/0.11.6)
- viem 2.58.14: [npm](https://www.npmjs.com/package/viem/v/2.58.14)
- Node 22, pnpm 12.30.1. Other exact versions are in package.json and pnpm-lock.yaml, resolved through the npm registry.

TypeScript 6.0.3 is pinned for compatibility with typescript-eslint 8.76.0, which declares support below 6.1.0.

Recharts 3.11.3 and react-is 19.3.1 were checked against the npm registry. The participation chart loads on demand and provides an equivalent data table.

The wallet control uses the [shadcn/ui new-york v4 button](https://ui.shadcn.com/r/styles/new-york-v4/button.json), vendored in the application under the [MIT license](../licenses/shadcn-ui-MIT.txt). Its runtime dependencies are pinned in package.json.
