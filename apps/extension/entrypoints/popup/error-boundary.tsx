import { CLIENT_HEADER, clientHeaderValue } from "@hype/contracts/client";
import { Component, type ErrorInfo, type ReactNode } from "react";

import { EXTENSION_VERSION, SITE_URL } from "@/lib/api";
import {
	clientErrorReport,
	crashReportsAllowed,
	createReportGate,
	sendClientError,
} from "@/lib/client-errors";

import { ErrorNotice } from "./components";

const reportGate = createReportGate();

/**
 * Firefox asks the player about crash reports, at install and in the add-on's
 * settings. Chrome has no such question: the store page tells about them.
 */
async function mayReport(): Promise<boolean> {
	if (!import.meta.env.FIREFOX) {
		return true;
	}
	try {
		return crashReportsAllowed(await browser.permissions.getAll());
	} catch {
		return false;
	}
}

/** Report a crash of the popup (best effort, a few per popup). */
export async function reportPopupError(error: unknown): Promise<void> {
	const err = error instanceof Error ? error : new Error(String(error));
	if (!(reportGate(err) && (await mayReport()))) {
		return;
	}
	await sendClientError(SITE_URL, clientErrorReport(err, EXTENSION_VERSION), {
		headers: {
			[CLIENT_HEADER]: clientHeaderValue("extension", EXTENSION_VERSION),
		},
	});
}

interface State {
	error: Error | null;
}

/** Root boundary of the popup: a render crash shows a retry, never a blank popup. */
export class PopupErrorBoundary extends Component<
	{ children: ReactNode },
	State
> {
	override state: State = { error: null };

	static getDerivedStateFromError(error: Error): State {
		return { error };
	}

	override componentDidCatch(error: Error, _info: ErrorInfo): void {
		reportPopupError(error);
	}

	override render() {
		if (this.state.error) {
			return (
				<main>
					<ErrorNotice
						message="Something went wrong in the extension."
						onRetry={() => this.setState({ error: null })}
					/>
				</main>
			);
		}
		return this.props.children;
	}
}
