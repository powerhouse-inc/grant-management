/** The name a grant record goes by, read from its state. */

const field = (from: unknown, key: string): unknown =>
  typeof from === "object" && from !== null
    ? (from as Record<string, unknown>)[key]
    : undefined;

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** A record's title from its state (`{ global }`); null when the kind has none or it is still empty. */
export function recordTitle(
  documentType: string | undefined,
  state: unknown,
): string | null {
  const global = field(state, "global");
  switch (documentType) {
    case "grant-management/call":
    case "grant-management/source":
      return text(field(global, "title"));
    case "grant-management/evidence":
      return (
        text(field(global, "title")) ||
        text(field(field(global, "file"), "name"))
      );
    case "grant-management/application":
      return text(field(field(global, "brief"), "name"));
    case "grant-management/company": {
      const facts = field(global, "facts");
      if (!Array.isArray(facts)) return null;
      for (const fact of facts) {
        if (field(fact, "key") === "NAME") return text(field(fact, "value"));
      }
      return null;
    }
    default:
      return null;
  }
}
