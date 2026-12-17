/**
 * Clean up: every morning, without a model. It deletes the personal files
 * that are due, and then asks the server to erase each one for good.
 *
 * Deleting is the one thing a job does that can't be taken back, so every
 * doubt keeps the file. A file is deleted only when it is marked personal,
 * no application that is still open uses it, no funded application lacks
 * the day its contract lets go of the files, and the day `deleteOn` gives
 * has come.
 *
 * Only an admin may erase. When the server can't be asked, the job reports
 * the file, so that an admin can ask.
 */
import { GrantSettings } from "../../../../document-models/grant-settings/index.js";
import { OUR_ZONE } from "../../../../editors/grant-management/kit/rules/deadline.js";
import {
  deleteOn,
  type FileUse,
} from "../../../../editors/grant-management/kit/rules/delete-on.js";
import { inZone } from "../../../../editors/grant-management/kit/rules/zones.js";
import {
  TYPES,
  all,
  companyDrives,
  isOpen,
  read,
  type ApplicationState,
} from "../documents.js";
import type { Doc, Ports } from "../ports.js";
import { write } from "../write.js";

type CleanUpPorts = Pick<Ports, "documents" | "writer" | "clock" | "erasure">;

export type CleanUpResult = {
  /** The personal files that were deleted. */
  deleted: string[];
  /** Of those, the ones the server was asked to erase. */
  erasureAsked: string[];
  /** Deleted, but the server couldn't be asked. An admin must ask it to erase these. */
  eraseByHand: { id: string; why: string }[];
  /** Funded applications whose files are kept until someone gives the contract's date. */
  askContractDate: string[];
  /** Personal files that stay. */
  kept: number;
};

/** Every place an application can point at a file from. */
function filesUsedBy(state: ApplicationState): Set<string> {
  const sources = [
    ...state.rows.flatMap((row) => row.statements),
    ...state.judgements,
  ].flatMap((each) => each.sources);
  return new Set(
    [
      ...state.rows.flatMap((row) => row.evidenceIds),
      ...state.packages.flatMap((each) => each.personalFileIds),
      ...sources.map((source) => source.documentId),
      state.result?.letterId,
    ].filter((id): id is string => typeof id === "string"),
  );
}

/** How one application uses a file, for `deleteOn`. An application counts as open when anything says so. */
export function fileUseOf(application: Doc<ApplicationState>): FileUse {
  const { state } = application;
  return {
    applicationId: application.id,
    closedOn: isOpen(state) ? null : (state.closedOn ?? null),
    funded: state.result?.funded === true,
    keepFilesUntil: state.keepFilesUntil ?? null,
  };
}

export async function cleanUp(ports: CleanUpPorts): Promise<CleanUpResult> {
  const result: CleanUpResult = {
    deleted: [],
    erasureAsked: [],
    eraseByHand: [],
    askContractDate: [],
    kept: 0,
  };
  const today = inZone(ports.clock.now(), OUR_ZONE).day;
  // Every application in every drive, so no use of a file is overlooked.
  const uses = new Map<string, FileUse[]>();
  for (const application of await all(ports, TYPES.application)) {
    for (const id of filesUsedBy(application.state)) {
      uses.set(id, [...(uses.get(id) ?? []), fileUseOf(application)]);
    }
  }
  const ask = new Set<string>();

  for (const drive of await companyDrives(ports)) {
    for (const listed of await all(ports, TYPES.evidence, drive.driveId)) {
      if (!listed.state.personal) continue;
      // Read again just before deciding: a person may have changed it.
      const file = await read(ports, TYPES.evidence, listed.id);
      if (file === null || !file.state.personal) continue;
      const used = uses.get(file.id) ?? [];
      const { addedAt } = file.state;
      // Without a day it was added and without a use, nothing says when it is due.
      const due =
        addedAt == null && used.length === 0
          ? null
          : deleteOn({ personal: true, addedAt: addedAt ?? "" }, used);
      if (due?.kind === "ASK_CONTRACT_DATE") ask.add(due.applicationId);
      if (due?.kind !== "ON" || due.day.slice(0, 10) > today) {
        result.kept++;
        continue;
      }
      await write(ports, {
        do: "DELETE",
        on: { id: file.id, type: TYPES.evidence },
      });
      result.deleted.push(file.id);
      try {
        await ports.erasure.request(file.id);
        result.erasureAsked.push(file.id);
      } catch (error) {
        const why =
          error instanceof Error &&
          error.message.startsWith("The connection has no erasure address")
            ? "No erasure connection is configured."
            : "The server did not confirm the erasure request.";
        await write(ports, {
          do: "RUN",
          on: drive.settings,
          actions: [
            GrantSettings.actions.recordErasureNeeded({
              documentId: file.id,
              name: file.name,
              deletedAt: ports.clock.now(),
              why,
            }),
          ],
        });
        result.eraseByHand.push({ id: file.id, why });
      }
    }
  }
  result.askContractDate = [...ask].toSorted();
  return result;
}
