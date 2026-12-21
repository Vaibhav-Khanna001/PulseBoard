// A plain object rather than `defineConfig`: in vitest 4.1 the `vitest/config`
// type entry re-exports itself, so `defineConfig` has no type declarations.
// Vitest reads this object exactly the same way.
export default {
  // Resolves the path aliases declared in tsconfig.json (needs Vite 8).
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
  },
};
