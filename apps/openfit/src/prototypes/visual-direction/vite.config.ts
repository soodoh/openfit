import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Isolated visual study: do not mount it in the authenticated app or ship it.
export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	plugins: [tailwindcss(), react()],
	server: { host: "127.0.0.1", port: 4175, strictPort: true },
});
