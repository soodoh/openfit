import { once } from "node:events";
import { type AddressInfo, connect, createServer, type Server } from "node:net";
import { text } from "node:stream/consumers";
import { afterEach, describe, expect, it } from "vitest";
import { forwardLoopback, remoteDaemonHost } from "./remote-daemon";

describe("remoteDaemonHost", () => {
	it.each([
		["tcp://t3code-dind-internal:2376", "t3code-dind-internal"],
		["tcp://10.0.0.5:2375", "10.0.0.5"],
		["tcp://[fd00::5]:2376", "[fd00::5]"],
	])("names the host of %s", (dockerHost, host) => {
		expect(remoteDaemonHost(dockerHost)).toBe(host);
	});

	it.each([
		undefined,
		"",
		"unix:///var/run/docker.sock",
		"tcp://127.0.0.1:2375",
		"tcp://localhost:2375",
		"tcp://[::1]:2375",
		"tcp://0.0.0.0:2375",
		"tcp://:2375",
	])("treats %s as a local daemon", (dockerHost) => {
		expect(remoteDaemonHost(dockerHost)).toBeUndefined();
	});
});

describe("forwardLoopback", () => {
	const closers: (() => void)[] = [];
	afterEach(() => {
		for (const close of closers.splice(0)) {
			close();
		}
	});

	async function listen(server: Server): Promise<number> {
		server.listen(0, "127.0.0.1");
		await once(server, "listening");
		closers.push(() => server.close());
		return (server.address() as AddressInfo).port;
	}

	async function forward(port: number, localPort?: number) {
		const forwarder = await forwardLoopback({
			host: "127.0.0.1",
			port,
			localPort,
		});
		closers.push(forwarder.close);
		return forwarder.port;
	}

	it("carries bytes both ways between a loopback port and the target", async () => {
		const target = await listen(
			createServer((socket) => {
				socket.once("data", (chunk) => socket.end(`echo:${chunk}`));
			}),
		);

		const client = connect(await forward(target), "127.0.0.1");
		client.write("ping");

		expect(await text(client)).toBe("echo:ping");
	});

	it("drops the client when the target refuses the connection", async () => {
		// Nothing listens on port 1, and no parallel test can be given it. A port freed
		// here could be taken again before the forwarder connects.
		const client = connect(await forward(1), "127.0.0.1");
		client.on("error", () => {});

		await once(client, "close");
	});

	it("rejects when the local port is taken, so nothing else gets probed", async () => {
		const taken = await listen(createServer());

		await expect(forward(taken, taken)).rejects.toThrow("EADDRINUSE");
	});
});
