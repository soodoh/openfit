import { createFileRoute } from "@tanstack/react-router";
import { readinessResponse } from "@/lib/health";

// HEAD is answered by the GET handler, without a body.
export const Route = createFileRoute("/health/ready")({
	server: {
		handlers: {
			GET: () => readinessResponse(),
		},
	},
});
