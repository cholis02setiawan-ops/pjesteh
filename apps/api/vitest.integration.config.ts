import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// NestJS relies on `emitDecoratorMetadata`, which esbuild (Vitest's default
// transform) does not emit. SWC compiles the test graph with the same
// decorator metadata the production `tsc` build uses, so dependency injection
// behaves identically in tests.
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: "es6" },
      jsc: {
        target: "es2022",
        parser: { syntax: "typescript", decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    globals: true,
    environment: "node",
    include: ["__tests__/integration/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
