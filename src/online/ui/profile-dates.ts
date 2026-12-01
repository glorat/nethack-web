export const day = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
