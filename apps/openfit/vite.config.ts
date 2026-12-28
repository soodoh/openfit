import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), "");

	// Make all env vars available to server-side code via process.env
	// (Vite only exposes VITE_* to client by default)
	for (const key of Object.keys(env)) {
		process.env[key] ??= env[key];
	}

	return {
		server: {
			port: 3000,
		},
		resolve: {
			tsconfigPaths: true,
		},
		plugins: [
			tailwindcss(),
			tanstackStart(),
			nitro({
				preset: "bun",
				plugins: ["./src/lib/startup-plugin.ts"],
				// The catalog's illustrations: their addresses change with their content,
				// so browsers may keep them for a year. Keep the address in step with
				// CATALOG_IMAGE_URL_PREFIX in db/catalog/image-url.ts.
				publicAssets: [
					{
						baseURL: "catalog-images",
						dir: "public/catalog-images",
						maxAge: 60 * 60 * 24 * 365,
					},
				],
			}),
			viteReact(),
		],
	};
});
