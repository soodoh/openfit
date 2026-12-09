import { createFileRoute } from "@tanstack/react-router";
import { livenessResponse } from "@/lib/health";

// HEAD is answered by the GET handler, without a body.
export const Route = createFileRoute("/health/live")({
	server: {
		handlers: {
			GET: () => livenessResponse(),
		},
	},
});
