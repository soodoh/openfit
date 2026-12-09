import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { genericOAuth } from "better-auth/plugins";
import { ne } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import type { SocialProvider } from "@/lib/auth-config";
import { authConfig, registrationPolicy } from "@/lib/auth-policy";
import { RESOLVED_CLIENT_IP_HEADER } from "@/lib/client-ip";
import { getInstanceConfig } from "@/lib/config";

const { origin, secrets } = getInstanceConfig();

export const auth = betterAuth({
	// Passed explicitly so Better Auth never reads its own environment variables.
	baseURL: origin,
	secret: secrets.getBetterAuthSecret(),
	database: drizzleAdapter(db, {
		provider: "sqlite",
		schema: {
			user: schema.users,
			session: schema.sessions,
			account: schema.accounts,
			verification: schema.verifications,
		},
	}),
	emailAndPassword: {
		enabled: authConfig.emailPassword.enabled,
	},
	socialProviders: Object.fromEntries(
		Object.entries(authConfig.socialProviders).map(([provider, config]) => [
			provider,
			{
				...config,
				clientSecret: secrets.getSocialClientSecret(provider as SocialProvider),
			},
		]),
	),
	plugins:
		authConfig.oidcProviders.length > 0
			? [
					genericOAuth({
						config: authConfig.oidcProviders.map((provider, index) => ({
							providerId: provider.providerId,
							clientId: provider.clientId,
							clientSecret: secrets.getOidcClientSecret(index),
							discoveryUrl: provider.discoveryUrl,
							issuer: provider.issuer,
							scopes: provider.scopes,
							pkce: provider.pkce,
							disableImplicitSignUp: !provider.allowAccountCreation,
						})),
					}),
				]
			: [],
	user: {
		additionalFields: {},
	},
	session: {
		expiresIn: 60 * 60 * 24 * 7, // 7 days
		updateAge: 60 * 60 * 24, // 1 day
	},
	advanced: {
		ipAddress: {
			// The /api/auth route, the only path through the rate limiter, always
			// sets or removes this header from the connection address and
			// OPENFIT_TRUSTED_PROXIES. Server code calling auth.api with raw request
			// headers gets no such guarantee, so don't rely on the IP there.
			ipAddressHeaders: [RESOLVED_CLIENT_IP_HEADER],
		},
	},
	rateLimit: {
		customRules: {
			// Every page load reads the session. When the runtime gives no
			// connection address, all visitors share one bucket, which only resets
			// after 10 quiet seconds; a 429 here would show signed-in users the
			// guest landing.
			"/get-session": false,
		},
	},
	callbacks: {
		session: ({
			session,
			user,
		}: {
			session: { user: Record<string, unknown>; [key: string]: unknown };
			user: { id: string };
		}) => {
			return {
				...session,
				user: {
					...session.user,
					id: user.id,
				},
			};
		},
	},
	databaseHooks: {
		user: {
			create: {
				before: async (_user, context) => {
					const denial = await registrationPolicy.checkUserCreation(context);
					if (denial) {
						throw APIError.fromStatus("FORBIDDEN", { message: denial.message });
					}
				},
				after: async (user) => {
					const otherUser = await db.query.users.findFirst({
						where: ne(schema.users.id, user.id),
					});
					const repUnits = await db
						.select()
						.from(schema.repetitionUnits)
						.limit(1)
						.all();
					const weightUnits = await db
						.select()
						.from(schema.weightUnits)
						.limit(1)
						.all();

					await db
						.insert(schema.userProfiles)
						.values({
							id: nanoid(),
							userId: user.id,
							role: otherUser ? "USER" : "ADMIN",
							defaultRepetitionUnitId: repUnits[0]?.id ?? null,
							defaultWeightUnitId: weightUnits[0]?.id ?? null,
							theme: "system",
						})
						.run();
				},
			},
		},
	},
});

export type Session = typeof auth.$Infer.Session;
