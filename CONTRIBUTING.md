# Contributing to HeadCleaner

Thank you for your interest in contributing to **HeadCleaner**!

## Safety Principles (Release-Blocking)

Every proposed change must adhere to our non-negotiable safety policy:
- **No Blind Deletion:** Any new recommendation rule must include verified evidence and clear rebuild hints.
- **Inviolability of R0 Paths:** Operating system files, user documents, and version control structures (`.git`) must never be selectable for deletion.
- **Duplicate Preservation:** Every duplicate operation must preserve at least one verified primary copy.
- **TOCTOU Defense:** Never trust scan data alone at execution time; verify file identity immediately before filesystem changes.

## Development Workflow

1. Ensure all tests pass: `cargo test --workspace`
2. Ensure strict clippy compliance: `cargo clippy --workspace -- -D warnings`
3. Ensure TypeScript builds without error: `pnpm build`
4. Submit PR with detailed descriptions and reproduction steps.

