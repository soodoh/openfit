import { BlockList, isIP } from "node:net";
import type { ConfigIssue } from "@/lib/config-source";

export type TrustedProxies = { has(ip: string): boolean };

export type ClientIpSettings = {
	trustedProxies: string[];
	clientIpHeader: string | null;
};

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9a-z-]+$/;

function family(ip: string): "ipv4" | "ipv6" {
	return isIP(ip) === 4 ? "ipv4" : "ipv6";
}

function isProxyEntry(entry: string): boolean {
	const [address = "", prefix, extra] = entry.split("/");
	const version = isIP(address);
	if (version === 0 || extra !== undefined) return false;
	if (prefix === undefined) return true;
	return /^\d+$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128);
}

/**
 * Validates OPENFIT_TRUSTED_PROXIES and OPENFIT_CLIENT_IP_HEADER, recording an
 * issue for any entry it can't use.
 */
export function parseClientIpSettings(
	trustedProxies: string | undefined,
	clientIpHeader: string | undefined,
	issues: ConfigIssue[],
	variables = {
		trustedProxies: "OPENFIT_TRUSTED_PROXIES",
		clientIpHeader: "OPENFIT_CLIENT_IP_HEADER",
	},
): ClientIpSettings {
	const entries = (trustedProxies ?? "")
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);
	for (const entry of entries) {
		if (!isProxyEntry(entry))
			issues.push({
				variable: variables.trustedProxies,
				message: `Invalid entry "${entry}": expected an IP address or CIDR range such as 172.18.0.2 or 172.18.0.0/16.`,
			});
	}
	const header = clientIpHeader?.trim().toLowerCase() || null;
	if (header && !HEADER_NAME.test(header))
		issues.push({
			variable: variables.clientIpHeader,
			message: `Invalid header name "${clientIpHeader?.trim()}": expected a header name such as cf-connecting-ip.`,
		});
	return {
		trustedProxies: entries.filter(isProxyEntry),
		clientIpHeader: header && HEADER_NAME.test(header) ? header : null,
	};
}

/** Builds a matcher for already-validated IP and CIDR entries. */
export function createTrustedProxies(entries: string[]): TrustedProxies {
	const list = new BlockList();
	for (const entry of entries) {
		const [address = "", prefix] = entry.split("/");
		if (prefix === undefined) list.addAddress(address, family(address));
		else list.addSubnet(address, Number(prefix), family(address));
	}
	return { has: (ip) => isIP(ip) !== 0 && list.check(ip, family(ip)) };
}

export function resolveClientIp({
	peerIp,
	headers,
	trustedProxies,
	clientIpHeader,
}: {
	peerIp: string | null;
	headers: Headers;
	trustedProxies: TrustedProxies | null;
	clientIpHeader: string | null;
}): string | null {
	if (!peerIp || !trustedProxies?.has(peerIp)) return peerIp;
	if (clientIpHeader) {
		const value = headers.get(clientIpHeader)?.trim() ?? "";
		return isIP(value) === 0 ? peerIp : value;
	}
	const chain = (headers.get("x-forwarded-for") ?? "")
		.split(",")
		.map((hop) => hop.trim())
		.filter(Boolean);
	for (let i = chain.length - 1; i >= 0; i--) {
		const hop = chain[i] ?? "";
		// A malformed hop means the chain can't be trusted past this point.
		if (isIP(hop) === 0) break;
		if (!trustedProxies.has(hop)) return hop;
	}
	return peerIp;
}

/** The only header Better Auth reads a client IP from; OpenFit always sets or removes it. */
export const RESOLVED_CLIENT_IP_HEADER = "x-openfit-client-ip";

function peerIpOf(request: Request): string | null {
	const ip = (request as Request & { ip?: unknown }).ip;
	return typeof ip === "string" && isIP(ip) !== 0 ? ip : null;
}

/**
 * Returns a copy of each auth request carrying OpenFit's resolved client IP, so
 * Better Auth never reads an address the client chose.
 */
export function createClientIpForwarder(
	settings: ClientIpSettings,
	warn: (message: string) => void = console.warn,
) {
	const trustedProxies =
		settings.trustedProxies.length > 0
			? createTrustedProxies(settings.trustedProxies)
			: null;
	if (settings.clientIpHeader && !trustedProxies)
		warn(
			`OPENFIT_CLIENT_IP_HEADER ${settings.clientIpHeader} is ignored because OPENFIT_TRUSTED_PROXIES is not set. Set OPENFIT_TRUSTED_PROXIES to the proxy addresses that send it.`,
		);
	let hinted = false;
	return (request: Request): Request => {
		const peerIp = peerIpOf(request);
		const headers = new Headers(request.headers);
		if (
			!hinted &&
			peerIp &&
			headers.has("x-forwarded-for") &&
			!trustedProxies?.has(peerIp)
		) {
			hinted = true;
			warn(
				`Ignoring x-forwarded-for from ${peerIp}, which is not in OPENFIT_TRUSTED_PROXIES. If a reverse proxy runs in front of OpenFit, set OPENFIT_TRUSTED_PROXIES to its address; until then every client behind it shares one sign-in rate limit.`,
			);
		}
		const clientIp = resolveClientIp({
			peerIp,
			headers,
			trustedProxies,
			clientIpHeader: settings.clientIpHeader,
		});
		if (clientIp) headers.set(RESOLVED_CLIENT_IP_HEADER, clientIp);
		else headers.delete(RESOLVED_CLIENT_IP_HEADER);
		return new Request(request, { headers });
	};
}
