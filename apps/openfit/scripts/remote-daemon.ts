// A port published on a remote Docker daemon's loopback cannot be reached from
// the client, so the E2E and smoke harnesses publish on the daemon's network
// interfaces instead. Run by e2e-pr.sh as:
//
//   bun remote-daemon.ts          prints the remote daemon's host, if any
//   bun remote-daemon.ts <port>   forwards 127.0.0.1:<port> to it until killed,
//                                 printing "ready" once it listens

import { once } from "node:events";
import { type AddressInfo, connect, createServer, type Socket } from "node:net";

const LOCAL_HOSTS = /^(|localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\])$/;

/** The daemon's host name when `DOCKER_HOST` is a non-loopback tcp:// address. */
export function remoteDaemonHost(dockerHost = ""): string | undefined {
	// `tcp://:2375` means this machine to Docker, but is not a URL.
	if (!dockerHost.startsWith("tcp://") || dockerHost.startsWith("tcp://:")) {
		return undefined;
	}
	const { hostname } = new URL(dockerHost);
	return LOCAL_HOSTS.test(hostname) ? undefined : hostname;
}

/** Forwards a loopback port (an ephemeral one by default) to `host:port`. */
export async function forwardLoopback(options: {
	readonly host: string;
	readonly port: number;
	readonly localPort?: number;
}): Promise<{ port: number; close: () => void }> {
	// `net.connect` takes an IPv6 address without the brackets a URL needs.
	const host = options.host.replace(/^\[|\]$/g, "");
	const sockets = new Set<Socket>();
	const server = createServer((client) => {
		const upstream = connect(options.port, host);
		for (const [socket, peer] of [
			[client, upstream],
			[upstream, client],
		] as const) {
			sockets.add(socket);
			socket.once("close", () => sockets.delete(socket));
			socket.on("error", () => peer.destroy());
		}
		client.pipe(upstream).pipe(client);
	});
	server.listen(options.localPort ?? 0, "127.0.0.1");
	await once(server, "listening");
	return {
		port: (server.address() as AddressInfo).port,
		close: () => {
			server.close();
			for (const socket of sockets) {
				socket.destroy();
			}
		},
	};
}

if (import.meta.main) {
	const host = remoteDaemonHost(process.env.DOCKER_HOST);
	const port = Number(process.argv[2]);
	if (!port) {
		console.log(host ?? "");
	} else if (host) {
		await forwardLoopback({ host, port, localPort: port });
		console.log("ready");
	}
}
