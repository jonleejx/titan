"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { closeOnBack } from "@hype/ui/lib/drawer-back";
import { attachPull } from "@hype/ui/lib/drawer-pull";
import { cn } from "cn";
import { type ReactNode, useCallback, useRef } from "react";

/*
 * A sheet from the bottom of a phone screen, like Instagram's comments: it
 * opens at half the screen over the page, a pull up gives it nearly all of it
 * (#6965), its list scrolls inside, a pull or a flick down closes it, the
 * backdrop or Esc does too, and its footer (a composer) stays pinned on top of
 * the keyboard. The page under it keeps its scroll position. Styles:
 * `.bottom-sheet` in sheet-motion.css; its height and the fingers on it:
 * lib/drawer-pull.ts.
 *
 * Put a `SheetBody` (scrolls) and optionally a `SheetFooter` inside
 * (sheet-parts.tsx: plain markup, so a list can use them without this file).
 */

export { SheetBody, SheetFooter } from "./sheet-parts";

export function BottomSheet({
	open,
	onOpenChange,
	title,
	aside,
	actions,
	children,
	className,
	finalFocus,
	initialFocus,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** The sheet's name, centred under the handle. */
	title: ReactNode;
	/** Shown after the title (a count). */
	aside?: ReactNode;
	/** Buttons beside the title, which then sits on the left as a heading. */
	actions?: ReactNode;
	/** A `SheetBody`, then optionally a `SheetFooter`. */
	children: ReactNode;
	className?: string;
	finalFocus?: DialogPrimitive.Popup.Props["finalFocus"];
	initialFocus?: DialogPrimitive.Popup.Props["initialFocus"];
}) {
	const change = useRef(onOpenChange);
	change.current = onOpenChange;
	const detach = useRef<(() => void) | null>(null);
	const setPopup = useCallback((el: HTMLDivElement | null) => {
		detach.current?.();
		detach.current = null;
		if (!el) {
			return;
		}
		const close = () => change.current(false);
		const offBack = closeOnBack(el, close);
		const offPull = attachPull(el, {
			close,
			handle: "[data-sheet-drag]",
			sized: true,
		});
		detach.current = () => {
			offBack();
			offPull();
		};
	}, []);

	return (
		<DialogPrimitive.Root
			onOpenChange={(next) => onOpenChange(next)}
			open={open}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Backdrop
					className="motion-backdrop fixed inset-0 isolate z-50 bg-black/40"
					data-slot="sheet-backdrop"
					// Over another window too: only its own backdrop closes a window.
					forceRender
				/>
				<DialogPrimitive.Popup
					className={cn(
						"fixed inset-x-0 bottom-sheet z-50 mx-auto flex w-[calc(100%-2*var(--sheet-gap))] md:max-w-xl flex-col overflow-hidden rounded-(--sheet-radius) bg-popover text-popover-foreground shadow-[0_-12px_40px_-16px_rgb(0_0_0/0.35)] outline-none",
						className
					)}
					data-slot="bottom-sheet"
					finalFocus={finalFocus}
					initialFocus={initialFocus}
					ref={setPopup}
				>
					<div
						className={cn(
							"relative flex min-h-11 shrink-0 cursor-grab touch-none select-none flex-col items-center pt-2 pb-2 active:cursor-grabbing",
							actions ? "px-4" : "px-12"
						)}
						data-sheet-drag=""
					>
						<span
							aria-hidden="true"
							className="h-1 w-10 rounded-full bg-foreground/20"
						/>
						<div
							className={cn(
								"mt-3 flex items-center",
								actions && "w-full justify-between gap-3"
							)}
						>
							<DialogPrimitive.Title
								className={cn(
									"flex items-baseline gap-1.5",
									actions
										? "min-w-0 pl-2 font-display font-extrabold text-base uppercase leading-tight"
										: "font-semibold text-[15px]"
								)}
							>
								{title}
								{aside}
							</DialogPrimitive.Title>
							{actions ? (
								<div className="flex shrink-0 items-center gap-2">
									{actions}
								</div>
							) : null}
						</div>
						{/* Seen only while the keyboard is on it: fingers pull the handle. */}
						<span className="absolute top-2 right-3 z-10">
							<DialogPrimitive.Close className="sr-only rounded-full outline-none focus-visible:not-sr-only focus-visible:ring-2 focus-visible:ring-ring">
								<span className="block rounded-full bg-popover px-3 py-1 font-medium text-popover-foreground text-sm">
									Close
								</span>
							</DialogPrimitive.Close>
						</span>
					</div>
					{children}
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
