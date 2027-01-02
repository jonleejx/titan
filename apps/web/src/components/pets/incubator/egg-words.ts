/** "12 hours", "1.5 days", "3 days". */
export const hoursWords = (hours: number): string =>
	hours < 24 ? `${hours} hours` : `${hours / 24} days`;
