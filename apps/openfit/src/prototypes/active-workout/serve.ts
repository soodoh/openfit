import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const server = await createServer({
	root: fileURLToPath(new URL(".", import.meta.url)),
	configFile: false,
	plugins: [react(), tailwind()],
	server: {
		host: process.argv.includes("--lan") ? "0.0.0.0" : "127.0.0.1",
		port: 4187,
		strictPort: true,
	},
});
await server.listen();
server.printUrls();
console.log("Open /workout?variant=A");
