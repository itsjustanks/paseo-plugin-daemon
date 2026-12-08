# Verification

All values and labels in tests are synthetic. No live vault, actual issuance,
credential import, preference mutation or replication to another machine occurred.

`host-test -- npx vitest run tests/env-catalog.test.ts tests/vault-access-ui.test.tsx tests/vault-commands.test.ts`

Ten tests passed: encrypted storage and revision checks; redacted, explicit-purpose
issuance; audit migration; names-only filtered discovery; masked request form;
no issuance until purpose/confirmation; values absent from query cache; owner
switch clears draft; slash requests reject value-bearing input. UI behavior was
verified with the native React renderer against synthetic RPCs; no browser capture
of a real credential screen was taken.
