import { createFileRoute } from "@tanstack/react-router";
import { readUploadedFile } from "@/lib/uploads";

export const Route = createFileRoute("/api/uploads/$")({
	server: {
		handlers: {
			GET: async ({ params }: { params: Record<string, string> }) => {
				try {
					const file = await readUploadedFile(params._splat ?? "");
					if (!file) {
						return new Response("Not found", { status: 404 });
					}
					return new Response(new Uint8Array(file.body), {
						headers: {
							"Content-Type": file.contentType,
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
