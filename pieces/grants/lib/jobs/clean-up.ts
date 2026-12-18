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
 *
 * The job never loses track of a file it deleted (ADR 0035). Before it
 * deletes, it writes the reminder an admin would get, marked as still
 * asking. Only the server's confirmation takes it back. A step cut off
 * between the delete and the confirmation leaves the reminder, so an admin
 * still asks. Each file is worked on its own: one that fails is kept, or
 * keeps its reminder, and the job goes on with the next. Run again, the job
 * repeats nothing it finished.
 */
import { GrantSettings } from "../../../../document-models/grant-settings/index.js";
import { OUR_ZONE } from "../../../../editors/grant-management/kit/rules/deadline.js";
import {
  deleteOn,
  type FileUse,
} from "../../../../editors/grant-management/kit/rules/delete-on.js";
import {
  fileUseOf as ruleFileUse,
  filesUsedBy,
} from "../../../../editors/grant-management/kit/rules/files-used-by.js";
import { inZone } from "../../../../editors/grant-management/kit/rules/zones.js";
import {
  TYPES,
  all,
  companyDrives,
  isOpen,
  read,
  type ApplicationState,
  type CompanyDrive,
  type EvidenceState,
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
  /**
   * Personal files the job couldn't finish with, because the server failed.
   * Each is kept, or was deleted and keeps its reminder. A drive's id when
   * its files couldn't be listed. Left out when there are none.
   */
  failed?: string[];
};

const NOT_CONFIRMED = "The server did not confirm the erasure request.";

type Settings = CleanUpPorts & { drive: CompanyDrive };

/** Takes back the job's own reminder. When that fails, the reminder stays for an admin. */
async function finishAsk(ports: Settings, documentId: string): Promise<void> {
  try {
    await write(ports, {
      do: "RUN",
      on: ports.drive.settings,
      actions: [GrantSettings.actions.finishErasureAsk({ documentId })],
    });
  } catch {
    // The reminder stays. An admin who finds the file erased confirms it.
  }
}

/** Whether the document is still there. When nobody can tell, it counts as gone, so its reminder stays. */
async function stillThere(ports: Settings, id: string): Promise<boolean> {
  try {
    return (await ports.documents.get(id)) !== null;
  } catch {
    return false;
  }
}

/**
 * Deletes one file that is due and asks the server to erase it. The
 * reminder is written first and taken back only once the server confirms.
 */
async function deleteAndErase(
  ports: Settings,
  file: Doc<EvidenceState>,
  result: CleanUpResult,
): Promise<void> {
  const reminder = {
    documentId: file.id,
    name: file.name,
    deletedAt: ports.clock.now(),
  };
  // A failure here keeps the file: nothing was deleted.
  await write(ports, {
    do: "RUN",
    on: ports.drive.settings,
    actions: [
      GrantSettings.actions.recordErasureNeeded({
        ...reminder,
        why: NOT_CONFIRMED,
        asking: true,
      }),
    ],
  });
  try {
    await write(ports, {
      do: "DELETE",
      on: { id: file.id, type: TYPES.evidence },
    });
  } catch (error) {
    // The delete may have gone through before the answer was lost. Only a
    // file that is still there has nothing to erase.
    if (await stillThere(ports, file.id)) await finishAsk(ports, file.id);
    throw error;
  }
  result.deleted.push(file.id);
  try {
    await ports.erasure.request(file.id);
  } catch (error) {
    const why =
      error instanceof Error &&
      error.message.startsWith("The connection has no erasure address")
        ? "No erasure connection is configured."
        : NOT_CONFIRMED;
    result.eraseByHand.push({ id: file.id, why });
    try {
      await write(ports, {
        do: "RUN",
        on: ports.drive.settings,
        actions: [
          GrantSettings.actions.recordErasureNeeded({ ...reminder, why }),
        ],
      });
    } catch {
      // The reminder written before the delete stays, with its own reason.
    }
    return;
  }
  result.erasureAsked.push(file.id);
  await finishAsk(ports, file.id);
}

/**
 * How one application uses a file, for `deleteOn`. An application counts as
 * open when anything says so. The rule is the one the Company screen shows.
 */
export function fileUseOf(application: Doc<ApplicationState>): FileUse {
  const { state } = application;
  const use = ruleFileUse({ ...state, id: application.id });
  return isOpen(state) ? { ...use, closedOn: null } : use;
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
  const failed: string[] = [];

  for (const drive of await companyDrives(ports)) {
    const settings: Settings = { ...ports, drive };
    // Reminders a step cut off before it could finish left behind.
    const leftOpen = (drive.settings.state.pendingErasures ?? []).flatMap(
      (each) => (each.asking === true ? [each.documentId] : []),
    );
    let files: Doc<EvidenceState>[];
    try {
      files = await all(ports, TYPES.evidence, drive.driveId);
    } catch {
      failed.push(drive.driveId);
      continue;
    }
    for (const listed of files) {
      if (!listed.state.personal) continue;
      try {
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
        await deleteAndErase(settings, file, result);
      } catch {
        failed.push(listed.id);
      }
    }
    // A file that still exists was never deleted, so its reminder goes. One
    // that is gone keeps it: nobody knows whether the server erased it.
    for (const documentId of leftOpen) {
      if (result.deleted.includes(documentId)) continue;
      if (await stillThere(settings, documentId)) {
        await finishAsk(settings, documentId);
      }
    }
  }
  result.askContractDate = [...ask].toSorted();
  return failed.length === 0 ? result : { ...result, failed };
}
