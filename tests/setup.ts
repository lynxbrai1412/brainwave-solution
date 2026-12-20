// Tests run against an isolated database so demo data is never touched.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://sprouts:sprouts@localhost:5432/study_sprouts_test?schema=public"
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-123"
;(process.env as Record<string, string>).NODE_ENV = "test"
