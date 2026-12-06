import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const server = await createServer({
	root: fileURLToPath(new URL(".", import.meta.url)),
	configFile: false,
	plugins: [react(), tailwind()],
	server: { host: "127.0.0.1", port: 4188, strictPort: true },
});
await server.listen();
server.printUrls();
