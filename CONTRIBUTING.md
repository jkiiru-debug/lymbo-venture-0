# Contributing to Lymbo Ventures

Thank you for contributing to the Lymbo Ventures codebase! Please follow these engineering standards when opening changes.

## Development Workflow

1. Create a feature branch from `main`.
2. Ensure dependencies are installed via `npm ci`.
3. Add or update automated tests under `tests/` covering any new route, validation rule, database query, or UI behavior.
4. Keep components and backend modules focused and well-typed. Avoid adding credentials, API keys, or default passwords in code.

## Required Verification Before Merging

Run the full check suite locally before pushing:

```bash
npm run typecheck
npm run lint
npm test
npm run test:py
npm run build
```

All checks run automatically on every pull request via `.github/workflows/ci.yml`.
