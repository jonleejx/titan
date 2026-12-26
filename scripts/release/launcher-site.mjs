// titan.tf with faults, for launcher-network.ps1: passes every read on to
// titan.tf and counts it, answers nothing while it is told to be slow, and
// signs a made-up player in. A write never reaches titan.tf.
//
//   node scripts/release/launcher-site.mjs <port>
import { createServer } from "node:http";
import { request } from "node:https";

const SITE = "titan.tf";
const PLAYER = {
	balances: {},
	unreadNotifications: 0,
	user: {
		id: "check",
		image: null,
		name: "Check",
		role: "user",
		steamId: null,
	},
};
let slow = false;
let signIn = null;
let seen = {};

function count(path, encoding) {
	seen[path] ??= { bytes: 0, encoding, requests: 0 };
	seen[path].requests += 1;
	return seen[path];
}

const json = (response, value, headers = {}) => {
	response.writeHead(200, { "content-type": "application/json", ...headers });
	response.end(JSON.stringify(value));
};

/** The script's own questions, never the launcher's. */
function control(url, response) {
	const step = url.pathname.slice("/check/".length);
	if (step === "slow") {
		slow = url.searchParams.get("on") === "1";
	} else if (step === "clear") {
		seen = {};
	}
	json(response, { seen, signIn, slow });
}

function pass(incoming, response, path) {
	const { cookie: _, connection: __, host: ___, ...headers } = incoming.headers;
	const call = request(
		{ headers: { ...headers, host: SITE }, host: SITE, path: incoming.url },
		(answer) => {
			const entry = count(path, answer.headers["content-encoding"] ?? "none");
			answer.on("data", (part) => {
				entry.bytes += part.length;
			});
			response.writeHead(answer.statusCode, answer.headers);
			answer.pipe(response);
		}
	);
	call.on("error", () => response.destroy());
	response.on("close", () => call.destroy());
	call.end();
}

createServer((incoming, response) => {
	const url = new URL(incoming.url, "http://localhost");
	const path = url.pathname;
	if (path.startsWith("/check/")) {
		control(url, response);
	} else if (slow) {
		count(path, "never answered");
	} else if (path === "/api/auth/steam/sign-in") {
		const back = new URL(url.searchParams.get("callbackURL"));
		signIn = back.searchParams.get("state");
		response.end("The check goes on in the launcher.");
	} else if (path === "/api/auth/steam/desktop/exchange") {
		json(response, {}, { "set-cookie": "check.session_token=check" });
	} else if (path === "/api/core/me" && incoming.headers.cookie) {
		json(response, PLAYER);
	} else if (incoming.method === "GET") {
		pass(incoming, response, path);
	} else {
		json(response, {});
	}
}).listen(Number(process.argv[2]), "127.0.0.1");
