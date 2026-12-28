import { availableParallelism } from "node:os";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig, type Plugin } from "vitest/config";

// `@tanstack/start-server-core/createStartHandler` does dynamic subpath imports
// of TanStack Start virtual entry IDs that upstream's package.json#imports never
// declares — they're meant to be filled in by the TanStack Start Vite plugin at
// production build time. Vitest doesn't load that plugin, so Rolldown's dep
// optimizer crashes pre-bundling. This stub serves no-op modules with the named
// exports that downstream code actually imports (`getRouter`,
// `startInstance`, and plugin adapter metadata).
const ROUTER_STUB_ID = "\0virtual:tanstack-router-entry";
const START_STUB_ID = "\0virtual:tanstack-start-entry";
const PLUGIN_ADAPTERS_STUB_ID = "\0virtual:tanstack-start-plugin-adapters";
const MANIFEST_STUB_ID = "\0virtual:tanstack-start-manifest";
const tanstackVirtualEntriesStub: Plugin = {
	name: "stub-tanstack-virtual-entries",
	enforce: "pre",
	resolveId(id) {
		if (id === "#tanstack-router-entry") {
			return ROUTER_STUB_ID;
		}
		if (id === "#tanstack-start-entry") {
			return START_STUB_ID;
		}
		if (id === "#tanstack-start-plugin-adapters") {
			return PLUGIN_ADAPTERS_STUB_ID;
		}
		if (id === "tanstack-start-manifest:v") {
			return MANIFEST_STUB_ID;
		}
	},
	load(id) {
		if (id === ROUTER_STUB_ID) {
			return "export async function getRouter() {}";
		}
		if (id === START_STUB_ID) {
			return "export const startInstance = undefined;";
		}
		if (id === PLUGIN_ADAPTERS_STUB_ID) {
			return "export const hasPluginAdapters = false; export const pluginSerializationAdapters = [];";
		}
		if (id === MANIFEST_STUB_ID) {
			return "export const tsrStartManifest = () => ({ routes: {} });";
		}
	},
};

export default defineConfig({
	plugins: [react()],
	resolve: {
		tsconfigPaths: true,
	},
	optimizeDeps: {
		include: ["dayjs"],
	},
	test: {
		globals: true,
		// Builds the generated catalog files. Projects don't inherit it, so it
		// runs once per test run.
		globalSetup: "./db/catalog/global-setup.ts",
		// Several agent worktrees run suites on one host at once.
		maxWorkers: Math.max(1, Math.min(availableParallelism() - 1, 6)),
		coverage: {
			provider: "istanbul",
			reporter: ["text", "json-summary", "html"],
			include: ["src/**/*.{ts,tsx}"],
			exclude: [
				"src/**/*.test.{ts,tsx}",
				"src/routeTree.gen.ts",
				"src/hooks.ts",
				"src/lib/api-types.ts",
				"db/schema/**",
			],
			thresholds: {
				statements: 95,
				branches: 90,
				functions: 95,
				lines: 95,
			},
		},
		projects: [
			{
				// Defensive: unit-node doesn't currently exercise the unresolved
				// virtuals, but a future lib test pulling in start-server-core
				// would fail without this.
				plugins: [tanstackVirtualEntriesStub],
				resolve: {
					tsconfigPaths: true,
				},
				test: {
					name: "unit-node",
					// Without it, a mock keeps the return value an earlier test gave it,
					// and a test that never sets it up can still pass.
					mockReset: true,
					environment: "node",
					// Database setup on a busy host can outlast Vitest's 5s and 10s defaults.
					testTimeout: 20_000,
					hookTimeout: 20_000,
					include: [
						"db/**/*.test.ts",
						"src/lib/**/*.test.ts",
						"src/routes/api/**/*.test.ts",
						"scripts/**/*.test.ts",
						"src/test/**/*.test.ts",
					],
					exclude: ["node_modules", ".output", "src/lib/use-*.test.ts"],
				},
			},
			{
				// Rolldown's dep optimizer runs its own plugin pipeline separate
				// from Vite's, so the stub must appear in BOTH arrays: plugins[]
				// for normal module resolution and rolldownOptions.plugins[] for
				// the pre-bundle scan that would otherwise crash.
				plugins: [tailwindcss(), tanstackVirtualEntriesStub],
				optimizeDeps: {
					rolldownOptions: {
						plugins: [tanstackVirtualEntriesStub],
					},
				},
				resolve: {
					tsconfigPaths: true,
				},
				test: {
					name: "unit-browser",
					// Without it, a mock keeps the return value an earlier test gave it,
					// and a test that never sets it up can still pass.
					mockReset: true,
					// A failing `expect.element` retries until the test's time is up, so
					// this is what each one costs (Vitest's browser default is 15s).
					// `expect.poll.timeout` doesn't shorten it, because locators get the
					// test's remaining time unless the provider sets `actionTimeout`, and
					// setting that makes the error stop naming the locator.
					testTimeout: 8000,
					setupFiles: ["./vitest.setup.ts"],
					include: [
						"src/*.test.{ts,tsx}",
						"src/components/**/*.test.{ts,tsx}",
						"src/hooks/**/*.test.{ts,tsx}",
						"src/routes/**/*.test.{ts,tsx}",
						"src/lib/use-*.test.ts",
					],
					exclude: [
						"node_modules",
						".output",
						// API route tests are pure server logic - run in node project
						"src/routes/api/**/*.test.ts",
					],
					browser: {
						enabled: true,
						provider: playwright(),
						headless: true,
						instances: [{ browser: "chromium" }],
						// Hides Vite's error overlay on the orchestrator page;
						// vitest.setup.ts does the same in the tester iframe.
						// `server.hmr.overlay: false` has no effect: Vitest sets
						// `server.hmr` to false, and Vite reads `overlay` only when
						// `hmr` is an object.
						orchestratorScripts: [
							{ src: "./src/test/hide-vite-error-overlay.ts" },
						],
					},
				},
			},
		],
	},
});
