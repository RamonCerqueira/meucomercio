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

export function listKinds(field: ListKey) {
  return ["", "Editar ", "Anterior ", "Inativar ", "Reativar "].map(
    (prefix) => prefix + lists[field],
  );
}
export function catalog(
  field: ListKey,
  events: { kind: string; label: string; id: number }[],
  previous: string[],
) {
  const kinds = listKinds(field);
  const active = choices(field, [], []),
    inactive = new Map<string, string>();
  for (const e of events
    .filter((e) => kinds.includes(e.kind))
    .sort((a, b) => a.id - b.id)) {
    const key = keyOf(field, e.label);
    active.delete(key);
    inactive.delete(key);
    if (e.kind === kinds[3]) inactive.set(key, e.label);
    else if (e.kind !== kinds[2]) active.set(key, e.label);
  }
  for (const value of previous) {
    const key = keyOf(field, value);
    if (key && !inactive.has(key) && !active.has(key))
      active.set(
        key,
        field === "unit" ? tidy(value).toUpperCase() : tidy(value),
      );
  }
  return { active, inactive };
}
