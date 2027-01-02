"use client";

import { cn } from "cn";
import { type ReactNode, useEffect, useRef } from "react";
import { closeOnBack } from "../lib/drawer-back";
import { attachPull } from "../lib/drawer-pull";

/**
 * The credenza part of the dialogs (as in Ryu's dialog.tsx): on a phone
 * every dialog is a drawer from the bottom of the screen (styles in
 * drawer-phone.css, `.drawer-on-phone`). This is its handle. The handle, the
 * header and the content pull the drawer up to nearly the whole screen, back
 * down and shut, like a native sheet, and a tap on the handle goes to the other
 * height (lib/drawer-pull.ts, #6965). Hidden from the phone width
 * (lib/phone.ts) up.
 *
 * `onDismiss` closes the dialog, also for Back on an Android phone
 * (lib/drawer-back.ts). A tap outside is the window's own (#4582).
 *
 * `children` (the dialog's close button) sit at the handle's right end: the
 * handle stays pinned while the drawer's content scrolls, so they stay in
 * reach (drawer-phone.css, `.drawer-on-phone`).
 *
 * The handle also lifts its drawer onto the on-screen keyboard (#2887): typing
 * in a picker's search left what it found behind the keyboard.
 */
export function DrawerGrip({
	onDismiss,
	children,
	className,
}: {
	/** Gets the drawer it pulled. */
	onDismiss: (popup: HTMLElement) => void;
	children?: ReactNode;
	className?: string;
}) {
	const grip = useRef<HTMLDivElement>(null);
	const dismiss = useRef(onDismiss);
	dismiss.current = onDismiss;

	// The header is solid only while content is under it (drawer-phone.css).
	useEffect(() => {
		const popup = grip.current?.parentElement;
		if (!popup) {
			return;
		}
		const mark = () =>
			popup.toggleAttribute("data-scrolled", popup.scrollTop > 0);
		mark();
		popup.addEventListener("scroll", mark, { passive: true });
		return () => popup.removeEventListener("scroll", mark);
	}, []);

	useEffect(() => {
		const popup = grip.current?.parentElement;
		if (!popup) {
			return;
		}
		const close = () => dismiss.current(popup);
		const offPull = attachPull(popup, { close, handle: ".drawer-grip" });
		const offBack = closeOnBack(popup, close);
		return () => {
			offPull();
			offBack();
		};
	}, []);

	return (
		<div
			className={cn(
				"drawer-grip sticky top-0 z-10 -mt-2 -mb-2 flex h-6 w-28 cursor-grab touch-none justify-self-center pt-1 md:hidden",
				className
			)}
			ref={grip}
		>
			<span
				aria-hidden="true"
				className="mx-auto h-1.5 w-12 rounded-full bg-muted-foreground/30"
			/>
			{children}
		</div>
	);
}
