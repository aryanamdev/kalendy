## Design Context

This project has captured design context via `/impeccable init` — read before making UI changes:

- [`PRODUCT.md`](PRODUCT.md): register (`product`), platform (`web`), users, purpose, positioning, and 5 design principles (system-of-record over stitched-together tools, serve the full Owner-to-Staff permission spectrum equally, precision over flash, reduce overhead not just display data, AI is structural not a widget).
- [`DESIGN.md`](DESIGN.md): visual system — North Star "The Ledger," one accent color (Deep Sage, `oklch(0.45 0.13 155)`), flat ring-bordered surfaces with shadow reserved for floating overlays only, single type family (Geist) carrying hierarchy through weight/size.

Run `/impeccable document` to refresh `DESIGN.md` if the visual system drifts from what's captured.

## Codebase Orientation

- [`docs/DEVELOPER_GUIDE.md`](docs/DEVELOPER_GUIDE.md): folder structure, the feature-module pattern, how to trace a request end-to-end, tech stack rationale, and what env vars/services need setting up. Read this before exploring the tree cold.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): the system-level rules (multi-tenancy, RBAC, security posture) that don't change between phases.
- [`docs/roadmap.md`](docs/roadmap.md) + `docs/phase-N-*.md`: per-phase product scope and design.
