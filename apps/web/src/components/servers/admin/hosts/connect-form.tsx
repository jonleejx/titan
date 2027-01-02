"use client";

import {
	CONNECT_NAME_MAX,
	CONNECT_PLACES,
	CONNECT_UNIT_MAX,
	type ConnectHostInput,
	type ConnectPlace,
	connectProblem,
	type HostConnected,
	ipv4Of,
	isGameFolder,
} from "@hype/contracts/staff-server-connect";
import type { ServerHost } from "@hype/contracts/staff-server-hosts";
import { Button } from "@hype/ui/components/button";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@hype/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@hype/ui/components/field";
import { Input } from "@hype/ui/components/input";
import { OptionSelect } from "@hype/ui/components/option-select";
import { Spinner } from "@hype/ui/components/spinner";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { api, errorMessage } from "@/lib/api-client";
import { toast } from "@/lib/toast";

import type { Connection } from "./connect-host";
import { hostApi } from "./host-queries";

const PLACES = CONNECT_PLACES.map(({ id, label }) => ({ label, value: id }));
const PLACE_ID = "connect-place";

/** The place by the server's country, where there is only one. */
const BY_COUNTRY: Partial<Record<string, ConnectPlace>> = {
	AU: "australiaeast",
	HK: "eastasia",
	ID: "indonesiacentral",
	IN: "centralindia",
	JP: "japaneast",
	MY: "malaysiawest",
	NL: "westeurope",
	SE: "swedencentral",
	SG: "southeastasia",
};

type TextKey = "fileOwner" | "gameFolder" | "ipv4" | "name" | "unit";

interface TextField {
	hint?: string;
	id: TextKey;
	label: string;
	max: number;
	placeholder?: string;
}

const MACHINE_FIELDS: readonly TextField[] = [
	{ id: "ipv4", label: "Public address", max: 15, placeholder: "203.0.113.7" },
	{
		hint: "The service on the machine that runs the game.",
		id: "unit",
		label: "Service",
		max: CONNECT_UNIT_MAX,
		placeholder: "tf2.service",
	},
	{
		hint: "The folder on the machine that has the tf folder in it.",
		id: "gameFolder",
		label: "Game folder",
		max: 200,
		placeholder: "/home/steam/tf2",
	},
	{
		hint: "Leave it empty to keep the owner the files have now.",
		id: "fileOwner",
		label: "Owner of the files (optional)",
		max: 21,
		placeholder: "1001:1001",
	},
];

const NAME_FIELD: TextField = {
	id: "name",
	label: "Name at Alchemy",
	max: CONNECT_NAME_MAX,
};

function TextInput({
	field: { hint, id, label, max, placeholder },
	onChange,
	value,
}: {
	field: TextField;
	onChange: (id: TextKey, value: string) => void;
	value: string;
}) {
	const inputId = `connect-${id}`;
	return (
		<Field>
			<FieldLabel htmlFor={inputId}>{label}</FieldLabel>
			<Input
				aria-describedby={hint ? `${inputId}-hint` : undefined}
				autoCapitalize="off"
				autoComplete="off"
				id={inputId}
				maxLength={max}
				onChange={(e) => onChange(id, e.target.value)}
				placeholder={placeholder}
				spellCheck={false}
				value={value}
			/>
			{hint ? (
				<FieldDescription id={`${inputId}-hint`}>{hint}</FieldDescription>
			) : null}
		</Field>
	);
}

/** What Alchemy has to know about the machine. Nothing is changed on it. */
export function ConnectForm({
	host,
	onClose,
	onConnected,
}: {
	host: ServerHost;
	onClose: () => void;
	onConnected: (connection: Connection) => void;
}) {
	const [texts, setTexts] = useState<Record<TextKey, string>>({
		fileOwner: "",
		gameFolder: "",
		ipv4: ipv4Of(host.address),
		name: host.name.slice(0, CONNECT_NAME_MAX).trim(),
		unit: "",
	});
	const [place, setPlace] = useState<ConnectPlace>(
		BY_COUNTRY[host.countryId.toUpperCase()] ?? CONNECT_PLACES[0].id
	);
	const [tried, setTried] = useState(false);
	const { gameFolder, ...rest } = texts;
	const input: ConnectHostInput = { ...rest, place };
	const problem =
		connectProblem(input) ??
		(isGameFolder(gameFolder)
			? null
			: "Give the full path of the game folder, like /home/steam/tf2.");
	const connect = useMutation({
		mutationFn: () =>
			api.post<HostConnected>(hostApi(host.id, "/connection"), input),
		onError: (error) =>
			toast.error(errorMessage(error, "Could not connect the server")),
		onSuccess: (connected) =>
			onConnected({ connected, gameFolder, unit: input.unit }),
	});
	const setText = (id: TextKey, value: string) =>
		setTexts((now) => ({ ...now, [id]: value }));
	return (
		<form
			className="space-y-4"
			noValidate
			onSubmit={(e) => {
				e.preventDefault();
				setTried(true);
				if (!(problem || connect.isPending)) {
					connect.mutate();
				}
			}}
		>
			<DialogHeader>
				<DialogTitle>Connect {host.name}</DialogTitle>
				<DialogDescription>
					Alchemy gets to know the machine, so staff can use its console, files
					and backups here. The game keeps running and nothing changes on the
					machine.
				</DialogDescription>
			</DialogHeader>
			<TextInput field={NAME_FIELD} onChange={setText} value={texts.name} />
			<Field>
				<FieldLabel htmlFor={PLACE_ID}>Where it runs</FieldLabel>
				<OptionSelect
					id={PLACE_ID}
					onValueChange={setPlace}
					options={PLACES}
					value={place}
				/>
			</Field>
			{MACHINE_FIELDS.map((field) => (
				<TextInput
					field={field}
					key={field.id}
					onChange={setText}
					value={texts[field.id]}
				/>
			))}
			{tried && problem ? (
				<p className="text-sm text-warning" role="alert">
					{problem}
				</p>
			) : null}
			<DialogFooter>
				<Button onClick={onClose} type="button" variant="outline">
					Cancel
				</Button>
				<Button busy={connect.isPending} type="submit">
					{connect.isPending ? <Spinner /> : null}
					Connect
				</Button>
			</DialogFooter>
		</form>
	);
}
