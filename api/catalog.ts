export const lists = {
  category: "Categoria",
  unit: "Unidade",
  location: "Localização",
} as const;
export type ListKey = keyof typeof lists;
export const tidy = (value: string) => value.trim().replace(/\s+/g, " ");
export const folded = (value: string) =>
  tidy(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function keyOf(field: ListKey, value: string) {
  const key = folded(value);
  return field === "unit" &&
    ["un", "unid", "und", "unidade", "unidades", "un."].includes(key)
    ? "un"
    : key;
}
export function choices(field: ListKey, records: string[], previous: string[]) {
  const map = new Map<string, string>();
  for (const value of [
    ...(field === "unit" ? ["UN", "CX", "PCT", "PAR", "KIT", "DZ"] : []),
    ...records,
    ...previous,
  ]) {
    const key = keyOf(field, value);
    if (key && !map.has(key))
      map.set(key, field === "unit" ? tidy(value).toUpperCase() : tidy(value));
  }
  return map;
}
