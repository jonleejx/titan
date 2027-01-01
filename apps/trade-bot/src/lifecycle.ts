// One way out of the process: every fatal condition (wrong Steam account,
// email Steam Guard, rejected refresh token without a password fallback,
// lease lost, compromise signal, uncaught exception) stops the processor,
// timers, Steam and the health server, then exits NON-ZERO so systemd
// `Restart=on-failure`, orchestrators and exit-code alerts see a failure. The
// steps start at once; only the exit itself waits for alerts still on their way.
import type { Logger } from "pino";

import { sleep } from "./backoff";

/** The exit waits for alerts at most this long, counted from the fatal condition. */
const ALERT_WAIT_MS = 5000;

export const ExitCode = {
	/** Fatal runtime condition (wrong account, compromise signal, ...). */
	Fatal: 1,
	/** Another instance holds the lease (EX_TEMPFAIL: retry later). */
	LeaseHeld: 75,
	Ok: 0,
	/** Uncaught exception (EX_SOFTWARE). */
	Software: 70,
	/** Invalid configuration (EX_CONFIG). */
	Config: 78,
} as const;

export interface Lifecycle {
	/** Send an alert the exit waits for. Never throws. */
	alert: (event: string, fields?: Record<string, unknown>) => void;
	fatal: (
		reason: string,
		code?: number,
		fields?: Record<string, unknown>
	) => Promise<void>;
	/** Shutdown steps, run in registration order. */
	onStop: (name: string, run: () => unknown) => void;
	shutdown: (signal: string) => Promise<void>;
	readonly stopping: boolean;
}

export function createLifecycle(options: {
	alert?: (event: string, fields: Record<string, unknown>) => unknown;
	exit: (code: number) => void;
	logger: Logger;
}): Lifecycle {
	const { logger } = options;
	const steps: { name: string; run: () => unknown }[] = [];
	let stopping: Promise<void> | null = null;
	const alertsOnTheWay = new Set<Promise<void>>();
	let alertLimit: Promise<void> = Promise.resolve();

	const alert: Lifecycle["alert"] = (event, fields = {}) => {
		const sent: Promise<void> = (async () => {
			try {
				await options.alert?.(event, fields);
			} catch {
				// alerting must never block the shutdown
			}
		})().finally(() => alertsOnTheWay.delete(sent));
		alertsOnTheWay.add(sent);
	};

	const stop = (reason: string, code: number): Promise<void> => {
		if (stopping) {
			return stopping;
		}
		stopping = (async () => {
			logger.info({ code, reason }, "shutting down");
			for (const step of steps) {
				try {
					// biome-ignore lint/performance/noAwaitInLoops: ordered shutdown
					await step.run();
				} catch (error) {
					logger.warn({ err: error, step: step.name }, "shutdown step failed");
				}
			}
			await Promise.race([Promise.all(alertsOnTheWay), alertLimit]);
			if (alertsOnTheWay.size > 0) {
				logger.warn("stopping before an alert was sent");
			}
			logger.info({ code }, "bye");
			options.exit(code);
		})();
		return stopping;
	};

	return {
		alert,
		fatal(reason, code = ExitCode.Fatal, fields = {}) {
			logger.fatal({ ...fields, code, reason }, "fatal condition, stopping");
			alert("bot.fatal", { ...fields, reason });
			alertLimit = sleep(ALERT_WAIT_MS);
			return stop(reason, code);
		},
		onStop(name, run) {
			steps.push({ name, run });
		},
		shutdown(signal) {
			if (!stopping) {
				alertLimit = sleep(ALERT_WAIT_MS);
			}
			return stop(signal, ExitCode.Ok);
		},
		get stopping() {
			return stopping !== null;
		},
	};
}
