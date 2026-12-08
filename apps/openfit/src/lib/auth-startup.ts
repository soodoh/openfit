import { definePlugin } from "nitro";
import { getAuthConfig } from "@/lib/auth-config";

/**
 * Nitro loads routes on the first request. Reading the auth settings in this
 * startup plugin makes an invalid value, such as a bad TRUSTED_PROXIES entry,
 * stop the server instead of failing every auth request.
 */
export default definePlugin(() => {
	getAuthConfig(process.env);
});
