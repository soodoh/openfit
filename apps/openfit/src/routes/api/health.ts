import { createFileRoute } from "@tanstack/react-router";
import { readinessResponse } from "@/lib/health";

// Kept as an alias of /health/ready for existing monitors.
export const Route = createFileRoute("/api/health")({
	server: {
		handlers: {
			GET: () => readinessResponse(),
		},
	},
});
