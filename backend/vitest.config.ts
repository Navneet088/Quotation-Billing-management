import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // money-flow.test.ts is an integration test against the real database; when
    // that database is remote (Supabase pooler), a multi-step document flow can
    // legitimately take longer than the 5 s default.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
