import { definePlugin } from "nitro";
import { abortStartup, validateStartup } from "@/lib/startup";

/**
 * Nitro loads routes on the first request. Validating the configuration in this
 * startup plugin stops the server on an invalid setting or secret file, instead
 * of failing requests later. scripts/start.ts has already run the same check in
 * production; this covers the dev server and a directly started bundle.
 */
export default definePlugin(() => {
	try {
		validateStartup();
	} catch (error) {
		abortStartup(error);
	}
});
