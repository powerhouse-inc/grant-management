import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // The tsconfig's paths, e.g. document-models/*, which tests import.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    // Agents' worktrees hold copies of the tests.
    exclude: [...configDefaults.exclude, ".claude/**"],
    // Screens show times in the viewer's zone. Tests run as a viewer in the
    // team's zone, so they pass the same on any machine; a test about another
    // viewer mocks the zone itself.
    env: { TZ: "Europe/Ljubljana" },
    coverage: {
      provider: "v8",
      include: [
        "document-models/**/src/reducers/**",
        "document-models/**/v*/modules/**",
        // The kit decides what is allowed and what a model may see, so it is held to the reducers' threshold.
        "editors/grant-management/kit/**/*.ts",
        // The jobs: every route to a model and every write a job makes.
        "pieces/grants/lib/**/*.ts",
      ],
      exclude: ["**/tests/**", "**/*.test.ts", "**/logo.ts"],
      thresholds: {
        lines: 95,
        branches: 95,
        functions: 95,
        statements: 95,
      },
    },
  },
});
