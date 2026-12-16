/** The bindings of the Workers test runtime. Typed loosely here because the Workers type package clashes with the DOM types. */
declare module 'cloudflare:workers' {
  export const env: object;
}

declare module 'cloudflare:test' {
  /** Applies the migrations `readD1Migrations` read in `vitest.config.ts`, which arrive as the `TEST_MIGRATIONS` binding. */
  export function applyD1Migrations(db: unknown, migrations: unknown): Promise<void>;
}
