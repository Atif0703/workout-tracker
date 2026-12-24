/** A name as compared: ignoring case and outer spaces. */
export const normalizeName = (name: string) => name.trim().toLowerCase()

/** Those whose name contains the search text. */
export function filterByName<T extends { name: string }>(items: T[], search: string): T[] {
  const query = normalizeName(search)
  return items.filter((item) => item.name.toLowerCase().includes(query))
}
