import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth";
import { authConfig, registrationPolicy } from "@/lib/auth-policy";
import { createClientIpForwarder } from "@/lib/client-ip";

const withClientIp = createClientIpForwarder(authConfig.clientIp);

export const Route = createFileRoute("/api/auth/$")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) =>
				auth.handler(withClientIp(request)),
			POST: async ({ request }: { request: Request }) => {
				const forwarded = withClientIp(request);
				const denial = await registrationPolicy.checkRequest(forwarded);
				return denial
					? Response.json({ error: denial.message }, { status: 403 })
					: auth.handler(forwarded);
			},
		},
	},
});

export default Route;
