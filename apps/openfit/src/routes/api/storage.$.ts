import { createFileRoute } from "@tanstack/react-router";
import { getDevStorageProxyUrl } from "@/lib/config";
import { parseResponseJson } from "@/lib/request-helpers";

// Development-only: Proxy Convex storage requests to the backend
export const Route = createFileRoute("/api/storage/$")({
	server: {
		handlers: {
			GET: async ({ params }: { params: Record<string, string> }) => {
				const convexUrl = getDevStorageProxyUrl();
				if (!convexUrl) {
					return new Response("Not found", { status: 404 });
				}
				const storagePath = params._splat;
				const response = await fetch(`${convexUrl}/api/storage/${storagePath}`);
				if (!response.ok) {
					return new Response(null, { status: response.status });
				}
				const contentType =
					response.headers.get("content-type") ?? "image/jpeg";
				const body = await response.arrayBuffer();
				return new Response(body, {
					headers: {
						"Content-Type": contentType,
						"Cache-Control": "public, max-age=31536000, immutable",
					},
				});
			},
			POST: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				const convexUrl = getDevStorageProxyUrl();
				if (!convexUrl) {
					return new Response("Not found", { status: 404 });
				}
				const storagePath = params._splat;
				const url = new URL(request.url);
				const queryString = url.search;
				const body = await request.arrayBuffer();
				const contentType =
					request.headers.get("content-type") ?? "application/octet-stream";
				const response = await fetch(
					`${convexUrl}/api/storage/${storagePath}${queryString}`,
					{
						method: "POST",
						headers: {
							"Content-Type": contentType,
						},
						body,
					},
				);
				if (!response.ok) {
					const errorText = await response.text();
					return new Response(errorText, { status: response.status });
				}
				const responseData =
					await parseResponseJson<Record<string, unknown>>(response);
				return Response.json(responseData);
			},
		},
	},
});

export default Route;
