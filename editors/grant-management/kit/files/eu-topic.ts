/**
 * A topic of the EU Funding & Tenders portal. Its page is an app shell:
 * a browser builds the text from a JSON file the page loads, and a fetch of
 * the page gets no text at all. So a call's file that links to the page is
 * fetched from that JSON, and the JSON is read as text pages with the words
 * a person sees on the page (ADR 0042). Its HTML parts are read as a web
 * page is, so a quote is checked against the words the model was sent.
 */
import { normalizeText } from "./normalize-text.js";
import { readHtml } from "./read-html.js";

const PORTAL_HOST = "ec.europa.eu";
const TOPIC_PAGE =
  "/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/";
const TOPIC_DATA =
  "https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/";

/**
 * Where the text of a topic's page is: its JSON, for a link to the page on
 * the portal. Null for any other link.
 */
export function topicDataLink(link: string): string | null {
  try {
    const url = new URL(link.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname.toLowerCase() !== PORTAL_HOST) return null;
    if (!url.pathname.startsWith(TOPIC_PAGE)) return null;
    // An older link carries its search after a semicolon, such as ";callCode=null".
    const [id] = decodeURIComponent(
      url.pathname.slice(TOPIC_PAGE.length),
    ).split(/[;/]/);
    return /^[A-Za-z0-9._-]+$/.test(id)
      ? `${TOPIC_DATA}${id.toLowerCase()}.json`
      : null;
  } catch {
    return null;
  }
}

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const textOf = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

const htmlText = (value: unknown): string | null => {
  const html = textOf(value);
  return html === null ? null : textOf(readHtml(html).text);
};

/** A day from the portal's milliseconds since 1970, which mark midnight UTC of that day. */
function dayOf(value: unknown): string | null {
  const ms = Number(value);
  return typeof value !== "boolean" && Number.isFinite(ms) && ms > 0
    ? new Date(ms).toISOString().slice(0, 10)
    : null;
}

/** An amount in euros, or null when the portal gives none (it writes 0 for none). */
function eurosOf(value: unknown): string | null {
  const amount = Number(value);
  return typeof value !== "boolean" && Number.isFinite(amount) && amount > 0
    ? `EUR ${new Intl.NumberFormat("en-US").format(amount)}`
    : null;
}

const once = (values: (string | null)[]) => [
  ...new Set(values.filter((value): value is string => value !== null)),
];

/** The lines of a topic's budget: the budget lines of this topic only, not of the call's other topics. */
function budgetLines(topic: Fields, identifier: string | null): string[] {
  const overview = topic.budgetOverviewJSONItem;
  if (identifier === null || !isFields(overview)) return [];
  const byLine = overview.budgetTopicActionMap;
  if (!isFields(byLine)) return [];
  const own = identifier.toLowerCase();
  const lines: string[] = [];
  for (const item of Object.values(byLine).flatMap(listOf)) {
    if (!isFields(item)) continue;
    const action = (textOf(item.action) ?? "").toLowerCase();
    if (action !== own && !action.startsWith(`${own} `)) continue;
    const years = isFields(item.budgetYearMap)
      ? Object.entries(item.budgetYearMap).flatMap(([year, amount]) => {
          const euros = eurosOf(amount);
          return euros === null ? [] : [`${euros} (${year})`];
        })
      : [];
    if (years.length > 0) lines.push(`Budget: ${years.join(", ")}`);
    const grants = Number(item.expectedGrants);
    if (Number.isInteger(grants) && grants > 0) {
      lines.push(`Expected number of grants: ${grants}`);
    }
    const least = eurosOf(item.minContribution);
    const most = eurosOf(item.maxContribution);
    const contribution =
      least !== null && most !== null && least !== most
        ? `${least} to ${most}`
        : (most ?? (least === null ? null : `at least ${least}`));
    if (contribution !== null) {
      lines.push(`Estimated EU contribution per project: ${contribution}`);
    }
    const model = textOf(item.deadlineModel);
    if (model !== null) lines.push(`Deadline model: ${model}`);
  }
  return once(lines);
}

/**
 * The text of a topic's JSON from the portal, `{ TopicDetails: { ... } }`:
 * a head with its ids, programme, type of action, days and budget, then its
 * description, conditions and submission notes. Null for any other text,
 * which is then read as plain text.
 */
export function topicText(json: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const topic = isFields(parsed) ? parsed.TopicDetails : null;
  if (!isFields(topic)) return null;

  const identifier = textOf(topic.identifier);
  const callTitle = textOf(topic.callTitle);
  const callId = textOf(topic.callIdentifier);
  const programme = isFields(topic.frameworkProgramme)
    ? textOf(topic.frameworkProgramme.description)
    : null;
  const actions = listOf(topic.actions).filter(isFields);
  const types = once(
    actions
      .flatMap((action) => listOf(action.types))
      .map((type) => (isFields(type) ? textOf(type.typeOfAction) : null)),
  );
  const opens = once(actions.map((action) => dayOf(action.plannedOpeningDate)));
  const deadlines = once(
    actions.flatMap((action) => listOf(action.deadlineDates).map(dayOf)),
  ).toSorted();

  const head = [
    textOf(topic.title),
    identifier === null ? null : `Topic: ${identifier}`,
    callTitle === null || callId === null
      ? (callTitle ?? callId) && `Call: ${callTitle ?? callId}`
      : `Call: ${callTitle} (${callId})`,
    programme === null ? null : `Programme: ${programme}`,
    types.length === 0 ? null : `Type of action: ${types.join("; ")}`,
    opens.length === 0 ? null : `Opening: ${opens.join(", ")}`,
    deadlines.length === 0 ? null : `Deadline: ${deadlines.join(", ")}`,
    ...budgetLines(topic, identifier),
  ];
  const sections = [
    ["Description", htmlText(topic.description)],
    ["Conditions", htmlText(topic.conditions)],
    ["Submission", htmlText(topic.sepTemplate)],
  ].flatMap(([name, text]) => (text === null ? [] : [`${name}\n\n${text}`]));
  return normalizeText(
    [head.filter((line) => line !== null).join("\n"), ...sections].join("\n\n"),
  );
}
