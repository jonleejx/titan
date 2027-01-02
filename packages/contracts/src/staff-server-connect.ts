/**
 * Staff console: connect a game server's machine to Alchemy
 * (`POST` and `DELETE /api/servers/admin/hosts/:id/connection`,
 * titantf/titan#666). The machine already runs the game with its own systemd
 * unit. Connecting only makes Alchemy know it and gives out the token of the
 * agent that somebody then puts on the machine; nothing is installed, started
 * or stopped. Disconnecting revokes that token and leaves the machine as it is.
 *
 * The rules both sides check. No zod: the web screens import this file.
 */

/** Where a machine can be shown, as Alchemy names it, and our words for it. */
export const CONNECT_PLACES = [
	{ id: "southeastasia", label: "Singapore" },
	{ id: "eastasia", label: "Hong Kong" },
	{ id: "malaysiawest", label: "Kuala Lumpur, Malaysia" },
	{ id: "indonesiacentral", label: "Jakarta, Indonesia" },
	{ id: "japaneast", label: "Tokyo, Japan" },
	{ id: "centralindia", label: "Pune, India" },
	{ id: "australiaeast", label: "Sydney, Australia" },
	{ id: "swedencentral", label: "Gävle, Sweden" },
	{ id: "westeurope", label: "Amsterdam, Netherlands" },
	{ id: "eastus", label: "Virginia, US East" },
	{ id: "northcentralus", label: "Illinois, US Central" },
	{ id: "westus2", label: "Washington, US West" },
] as const;

export type ConnectPlace = (typeof CONNECT_PLACES)[number]["id"];

export const CONNECT_PLACE_IDS: readonly ConnectPlace[] = CONNECT_PLACES.map(
	(place) => place.id
);

export const CONNECT_NAME_MIN = 2;
export const CONNECT_NAME_MAX = 48;
export const CONNECT_UNIT_MAX = 209;

const IPV4_RE =
	/^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
/** The agent on the machine takes no `:` in a unit's name. */
const UNIT_RE = /^[A-Za-z0-9][A-Za-z0-9@._-]{0,192}\.service$/;
const FILE_OWNER_RE = /^\d{1,10}:\d{1,10}$/;

export interface ConnectHostInput {
	/** Owner of the game files (`1001:1001`); empty: as it is on the machine. */
	fileOwner: string;
	/** The public IPv4 address players connect to. */
	ipv4: string;
	/** What Alchemy calls the server. */
	name: string;
	place: ConnectPlace;
	/** The systemd unit that runs the game. */
	unit: string;
}

/** The answer to a connect. The token is shown this once and never stored. */
export interface HostConnected {
	agentToken: string;
	/** The server's id at Alchemy. */
	alchemyId: string;
	/** Where the agent reports to. */
	controlPlaneUrl: string;
}

export const isIpv4 = (text: string): boolean => IPV4_RE.test(text);

/** The IPv4 address in a server's `host:port`, or "". */
export function ipv4Of(address: string): string {
	const host = address.trim().split(":")[0] ?? "";
	return isIpv4(host) ? host : "";
}

/** The port in a server's `host:port`; the game's own port without one. */
export function gamePortOf(address: string): number {
	const port = Number(address.trim().split(":")[1]);
	return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : 27_015;
}

/** What is wrong with the input, in words; null when it can be sent. */
export function connectProblem(input: ConnectHostInput): string | null {
	const name = input.name.trim();
	if (name.length < CONNECT_NAME_MIN || name.length > CONNECT_NAME_MAX) {
		return `A name has ${CONNECT_NAME_MIN} to ${CONNECT_NAME_MAX} characters.`;
	}
	if (!isIpv4(input.ipv4.trim())) {
		return "Give the machine's public address, like 203.0.113.7.";
	}
	if (!UNIT_RE.test(input.unit.trim())) {
		return "Give the name of the systemd service, like tf2.service.";
	}
	const owner = input.fileOwner.trim();
	if (owner && !FILE_OWNER_RE.test(owner)) {
		return "The owner of the files is two numbers, like 1001:1001.";
	}
	return null;
}

const GAME_FOLDER_RE = /^\/[A-Za-z0-9._/-]{1,200}$/;

/** True for the full path of a folder on the machine. */
export const isGameFolder = (path: string): boolean =>
	GAME_FOLDER_RE.test(path.trim()) && !path.includes("..");

/**
 * Parts of file names the agent never shows or backs up. The Titan pages hide
 * more than these by themselves; this keeps the keys out of Alchemy's own pages.
 */
const HIDDEN_NAMES = [
	"server.cfg",
	"api.cfg",
	"autoexec.cfg",
	"databases.cfg",
	"discord.cfg",
	"remotetargets",
	"tf2server",
	".local.cfg",
	".env",
	"token",
	"secret",
	"passw",
	"webhook",
	"id_rsa",
	"id_ed25519",
];

/** The settings of the agent on the machine, one per line. */
export function agentSettings(
	connected: HostConnected,
	{ gameFolder, unit }: { gameFolder: string; unit: string }
): string {
	return [
		"AGENT_RUNTIME=systemd",
		`AGENT_SYSTEMD_UNIT=${unit.trim()}`,
		`AGENT_DATA_DIR=${gameFolder.trim()}`,
		`AGENT_HIDDEN_NAMES=${HIDDEN_NAMES.join(",")}`,
		`AGENT_CONTROL_PLANE_URL=${connected.controlPlaneUrl}`,
		`AGENT_SERVER_ID=${connected.alchemyId}`,
		`AGENT_TOKEN=${connected.agentToken}`,
	].join("\n");
}
