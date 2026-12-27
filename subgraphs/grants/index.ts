/**
 * The grants subgraph: what the screens and the daily reminder read. Its one
 * mutation keeps a text as a file of a call, for whoever isn't in a browser;
 * documents are changed through their own operations. Every query checks what the caller may read before it reads
 * anything, and none returns a fit score. A query's `driveId` names one
 * Grant Management drive, by id or slug, and it answers with that drive's own
 * documents only. Any other drive answers like an empty one (ADR 0023).
 *
 * The logic is in `resolvers.ts`, as plain functions over the host that
 * `switchboard.ts` builds from a request.
 */
import {
  Subgraph,
  type Context,
  type SchemaBuilder,
  type SubgraphSchemaEntry,
} from "@powerhousedao/reactor-api";
import { ph } from "document-model";
import { GraphQLError } from "graphql";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { offerAssistant } from "./assistant.js";
import { startAutoSeed } from "./auto-seed.js";
import type { GrantsHost } from "./host.js";
import {
  grantsCall,
  grantsCalls,
  grantsLessons,
  grantsNow,
  grantsPage,
  grantsSources,
} from "./resolvers.js";
import {
  GrantsCall,
  GrantsCallRow,
  GrantsCallsShow,
  GrantsLesson,
  GrantsNow,
  GrantsPage,
  GrantsSource,
} from "./schema.js";
import { switchboardHost } from "./switchboard.js";

/** The longest text that `grantsKeepText` takes: about 40 pages. Files are for more. */
const MOST_KEPT_TEXT = 100_000;
const MOST_KEPT_NAME = 200;

export class GrantsSubgraph extends Subgraph {
  static override readonly subgraphName = "grants";

  /** Seeds the Grant workflows when this Switchboard holds the publisher's key (ADR 0048). */
  override async onSetup(): Promise<void> {
    await super.onSetup();
    offerAssistant();
    // Not awaited: the seed waits for the Switchboard to answer.
    void startAutoSeed();
  }

  /** The host of one request. */
  host(request: Context): GrantsHost {
    return switchboardHost(this, request);
  }

  static override getSchema(
    schema: SchemaBuilder<GrantsSubgraph>,
  ): readonly SubgraphSchemaEntry<GrantsSubgraph>[] {
    return [
      schema.query("grantsNow", {
        description:
          "What needs a person in a Grant Management drive, in order. The daily reminder reads the same list.",
        args: { driveId: ph.String({ required: true }) },
        type: ph.ref(GrantsNow, { required: true }),
        resolve: ({ args, request, subgraph }) =>
          grantsNow(subgraph.host(request), args),
      }),
      schema.query("grantsCalls", {
        description:
          "Open calls by deadline, the ones ruled out for the drive's companies with the reasons, or the ones that are over.",
        args: {
          driveId: ph.String({ required: true }),
          text: ph.String({
            description:
              "Words to find in the title, funder, programme or summary.",
          }),
          show: ph.ref(GrantsCallsShow, { description: "OPEN unless given." }),
          limit: ph.Int({ description: "Fifty unless given. At most 200." }),
        },
        type: ph.list(ph.ref(GrantsCallRow, { required: true }), {
          required: true,
        }),
        resolve: ({ args, request, subgraph }) =>
          grantsCalls(subgraph.host(request), args),
      }),
      schema.query("grantsCall", {
        description:
          "A call, its past awards, and our earlier decisions on calls of the same programme.",
        args: {
          driveId: ph.String({ required: true }),
          callId: ph.String({ required: true }),
        },
        type: ph.ref(GrantsCall),
        resolve: ({ args, request, subgraph }) =>
          grantsCall(subgraph.host(request), args),
      }),
      schema.query("grantsPage", {
        description:
          "One page of a file of a call, or of an evidence file. Served to whoever may read the document.",
        args: {
          documentId: ph.String({ required: true }),
          fileId: ph.String({
            description: "Which file of a call. Leave out for evidence.",
          }),
          page: ph.Int({ required: true, description: "Counted from 1." }),
          forModel: ph.Boolean({
            description:
              "True when the text is on its way to an AI model. A confidential or personal file is then refused.",
          }),
        },
        type: ph.ref(GrantsPage),
        resolve: ({ args, request, subgraph }) =>
          grantsPage(subgraph.host(request), args),
      }),
      schema.mutation("grantsKeepText", {
        description:
          "Keeps a text as an attachment of a call and gives its reference, for ADD_CALL_FILE. For a bot, which has no browser to upload with.",
        args: {
          callId: ph.String({ required: true }),
          name: ph.String({ required: true }),
          text: ph.String({ required: true }),
        },
        type: ph.String({ required: true }),
        resolve: async ({ args, request, subgraph }) => {
          const { callId, name, text } = args;
          if (text.length > MOST_KEPT_TEXT || name.length > MOST_KEPT_NAME)
            throw new GraphQLError("The text or its name is too long.");
          const handle = await subgraph.assertCanExecuteOperation(
            callId,
            "ADD_CALL_FILE",
            request,
          );
          const call = await request.clients.read.get(handle.fetchIdentifier);
          if (!GrantCall.utils.isDocumentOfType(call))
            throw new GraphQLError("The document isn't a call.");
          const type = "text/plain;charset=utf-8";
          const { ref } = await subgraph.attachmentsFor(request).upload({
            file: new Blob([text], { type }),
            fileName: name,
            mimeType: type,
            documentId: call.header.id,
          });
          return ref;
        },
      }),
      schema.query("grantsLessons", {
        description:
          "What earlier results taught us, for one funder or for all.",
        args: {
          driveId: ph.String({ required: true }),
          funder: ph.String(),
        },
        type: ph.list(ph.ref(GrantsLesson, { required: true }), {
          required: true,
        }),
        resolve: ({ args, request, subgraph }) =>
          grantsLessons(subgraph.host(request), args),
      }),
      schema.query("grantsSources", {
        description:
          "The places a Grant Management drive watches, with the result of each one's last check.",
        args: { driveId: ph.String({ required: true }) },
        type: ph.list(ph.ref(GrantsSource, { required: true }), {
          required: true,
        }),
        resolve: ({ args, request, subgraph }) =>
          grantsSources(subgraph.host(request), args),
      }),
    ];
  }
}
