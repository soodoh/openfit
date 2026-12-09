import fs from "node:fs/promises";
import { createFileRoute } from "@tanstack/react-router";
import { getStorageConfig } from "@/lib/config";
import { getUploadContentType, resolveUploadPath } from "@/lib/uploads";

export const Route = createFileRoute("/api/uploads/$")({
	server: {
		handlers: {
			GET: async ({ params }: { params: Record<string, string> }) => {
				try {
					const filename = params._splat;
					const filepath = resolveUploadPath(
						getStorageConfig().uploadsDir,
						filename,
					);
					if (!filepath) {
						return new Response("Not found", { status: 404 });
					}
					const buffer = await fs.readFile(filepath);
					const contentType = getUploadContentType(filename);
					return new Response(buffer, {
						headers: {
							"Content-Type": contentType,
							"Cache-Control": "public, max-age=31536000, immutable",
						},
					});
				} catch {
					return new Response("Not found", { status: 404 });
				}
			},
		},
	},
});

export default Route;
