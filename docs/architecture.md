# Architecture

```mermaid
flowchart LR
  Wallet[Browser wallet] --> Registry[Immutable registry]
  UI[Static React workspace] --> Wallet
  UI --> RPC[Public RPC]
  RPC --> Registry
  UI --> Verifier[Pure TypeScript verifier]
  Proof[Portable JSON] --> Verifier
```

The registry owns the public record. The frontend uses viem for reads and wallet transactions. Secrets are generated in the browser and kept in memory until exported in a private recovery file. The verifier reconstructs the result without using the reported panel as input. Static assets can be served by Cloudflare Pages or an IPFS gateway; configure SPA fallback to index.html for route refreshes.

For a content addressed static bundle, run `pnpm build:ipfs`. This uses relative asset paths and hash routing. The standard build uses browser history routing for Cloudflare Pages.
