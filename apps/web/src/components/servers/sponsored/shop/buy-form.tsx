"use client";

import {
	type ServerShop,
	SHOP_SERVER_NAME_MAX,
	SHOP_SERVER_NAME_MIN,
	SHOP_SLOTS,
} from "@hype/contracts/sponsored-server-shop";
import { Button } from "@hype/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@hype/ui/components/field";
import { Input } from "@hype/ui/components/input";
import { OptionSelect } from "@hype/ui/components/option-select";
import { RadioGroup, RadioGroupItem } from "@hype/ui/components/radio-group";
import Link from "next/link";
import { useState } from "react";

import { usd } from "@/components/support/format";
import { useFormErrors } from "@/hooks/use-form-errors";
import { useSessionDraft } from "@/hooks/use-session-draft";

import {
	pickedSize,
	placeOptions,
	type SizeChoice,
	sizeChoices,
	sizeText,
} from "./buy-model";
import { mayBeOrdered, useBuyServer } from "./purchase-queries";

const EMPTY = { name: "", placeId: "", sizeId: "", templateId: "" };
const EMAIL_MAX = 200;

/** Spaces alone pass the browser's own check. */
const nameFault = (name: string) =>
	name.trim().length < SHOP_SERVER_NAME_MIN
		? `Use at least ${SHOP_SERVER_NAME_MIN} characters.`
		: null;

function SizeCard({ cents, from, size }: SizeChoice & { from: boolean }) {
	const id = `b-size-${size.id}`;
	return (
		<label
			className="flex cursor-pointer gap-3 rounded-xl bg-tint px-3.5 py-3 has-data-checked:bg-tint-strong has-data-checked:ring-2 has-data-checked:ring-brand"
			htmlFor={id}
		>
			<RadioGroupItem className="mt-0.5" id={id} value={size.id} />
			<span className="min-w-0 flex-1">
				<span className="block font-medium text-sm">{size.name}</span>
				<span className="block text-muted-foreground text-xs">
					{sizeText(size)}
				</span>
			</span>
			<span className="shrink-0 text-right">
				<span className="block font-mono text-sm">
					{from ? "from " : ""}
					{usd(cents)}
				</span>
				<span className="block text-muted-foreground text-xs">a month</span>
			</span>
		</label>
	);
}

/**
 * Buy a server: pick it, pay at Alchemy, and it is set up by itself
 * (titantf/titan#672). The e-mail stays out of the draft.
 */
export function BuyForm({
	shop,
	userId,
}: {
	shop: ServerShop;
	userId: string;
}) {
	const form = useFormErrors();
	const [draft, setDraft, clearDraft] = useSessionDraft(
		`titan:server-buy-draft:${userId}`,
		EMPTY
	);
	const [email, setEmail] = useState("");
	const buy = useBuyServer(userId, clearDraft);
	const change = (id: string, next: Partial<typeof EMPTY>) => {
		setDraft((now) => ({ ...now, ...next }));
		form.clear(id);
	};

	// What was picked earlier may not be for sale any more.
	const places = placeOptions(shop);
	const placeId =
		places.find((place) => place.value === draft.placeId)?.value ?? "";
	const sizes = sizeChoices(shop, placeId);
	const picked = pickedSize(sizes, draft.sizeId);
	const [only, ...others] = shop.templates;
	const template =
		shop.templates.find(({ id }) => id === draft.templateId) ??
		(others.length === 0 ? only : undefined);

	const submit = () => {
		if (picked && placeId && template) {
			buy.mutate({
				email: email.trim(),
				monthlyCents: picked.cents,
				name: draft.name.trim(),
				placeId,
				sizeId: picked.size.id,
				templateId: template.id,
			});
		}
	};

	return (
		<form
			className="space-y-8"
			noValidate
			onSubmit={form.onSubmit(submit, () => ({
				"b-name": nameFault(draft.name),
			}))}
		>
			<FieldSet>
				<FieldLegend>1 · Server</FieldLegend>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor="b-place">Place</FieldLabel>
						<OptionSelect
							id="b-place"
							onValueChange={(next) => change("b-place", { placeId: next })}
							options={places}
							placeholder="Select a place"
							required
							value={placeId}
							{...form.invalid("b-place")}
						/>
						{form.error("b-place")}
						<FieldDescription>
							Pick one close to your players. It cannot be changed later.
						</FieldDescription>
					</Field>
					<Field>
						<FieldLabel id="b-size-label">Size</FieldLabel>
						<RadioGroup
							aria-labelledby="b-size-label"
							onValueChange={(next) =>
								change("b-size", { sizeId: String(next) })
							}
							value={picked?.size.id ?? ""}
						>
							{sizes.map((choice) => (
								<SizeCard key={choice.size.id} {...choice} from={!placeId} />
							))}
						</RadioGroup>
						<FieldDescription>
							Every size has {SHOP_SLOTS} player slots. Plugins and big maps
							need more memory.
						</FieldDescription>
					</Field>
				</FieldGroup>
			</FieldSet>

			<FieldSet>
				<FieldLegend>2 · Game</FieldLegend>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor="b-template">Game mode</FieldLabel>
						<OptionSelect
							id="b-template"
							onValueChange={(next) =>
								change("b-template", { templateId: next })
							}
							options={shop.templates.map(({ id, name }) => ({
								label: name,
								value: id,
							}))}
							placeholder="Select a game mode"
							required
							value={template?.id ?? ""}
							{...form.invalid("b-template")}
						/>
						{form.error("b-template")}
						<FieldDescription>
							{template?.description ? `${template.description} ` : ""}
							You can change it at any time. Not in the list?{" "}
							<Link
								className="underline"
								href="/servers/sponsored/order?by=staff"
							>
								Ask staff to set it up
							</Link>
							.
						</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor="b-name">Server name</FieldLabel>
						<Input
							id="b-name"
							maxLength={SHOP_SERVER_NAME_MAX}
							onChange={(e) => change("b-name", { name: e.target.value })}
							required
							value={draft.name}
							{...form.invalid("b-name")}
						/>
						{form.error("b-name")}
						<FieldDescription>
							Players see it in the server list.
						</FieldDescription>
					</Field>
				</FieldGroup>
			</FieldSet>

			<FieldSet>
				<FieldLegend>3 · Payment</FieldLegend>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor="b-email">E-mail for the receipt</FieldLabel>
						<Input
							autoComplete="email"
							id="b-email"
							maxLength={EMAIL_MAX}
							onChange={(e) => {
								setEmail(e.target.value);
								form.clear("b-email");
							}}
							required
							type="email"
							value={email}
							{...form.invalid("b-email")}
						/>
						{form.error("b-email")}
						<FieldDescription>
							It goes to Alchemy, which hosts our servers and takes the payment.
							Titan does not keep it.
						</FieldDescription>
					</Field>
				</FieldGroup>
				{picked && placeId ? (
					<p className="flex items-baseline justify-between gap-3 rounded-xl bg-tint px-3.5 py-3">
						<span className="text-sm">{picked.size.name}, each month</span>
						<span className="font-mono text-lg">{usd(picked.cents)}</span>
					</p>
				) : null}
				<p className="text-muted-foreground text-sm">
					You must be 18 or older to pay. The server renews each month until you
					stop it, and then runs until the paid time is over. There are no
					refunds. The payment page shows the final amount with any tax.
				</p>
				{form.summary()}
				{mayBeOrdered(buy.error) ? (
					<p className="text-destructive text-sm">
						Your server may already be ordered. Send it again as it is and you
						get that same one, never a second one. You can also look in{" "}
						<Link className="underline" href="/servers/sponsored/servers">
							My servers
						</Link>
						.
					</p>
				) : null}
				<div className="flex justify-end">
					<Button busy={buy.isPending || buy.isSuccess} type="submit">
						Continue to payment
					</Button>
				</div>
			</FieldSet>
		</form>
	);
}
