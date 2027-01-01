/* All screen copy lives in one file so future translation is straightforward. */

export const strings = {
  appName: "Grant Management",
  designSystemTag: "Design system",
  nav: {
    now: "Now",
    calls: "Calls",
    applications: "Applications",
    company: "Company",
    settings: "Settings",
  },
  workflows: {
    pill: {
      CHECKING: "Checking workflows",
      UNKNOWN: "Workflows unknown",
      READY: "Workflows ready",
      SETUP: "Workflows need setup",
      LIMITED: "Workflows need attention",
      STOPPED: "Workflows stopped",
      OUTDATED: "Workflows outdated",
    },
    title: "Grant workflows",
    checking: "Checking how the grant workflows stand…",
    unknown:
      "We can’t tell whether automatic tasks are running. Ask an admin to check.",
    ready:
      "All {planned} grant workflows are set up and switched on. Calls are read, facts found and reminders sent without anyone starting them.",
    running: "{running} of {planned} grant workflows are switched on.",
    needsIntro:
      "The workflows are switched on, but these connections need something filled in before every job can run:",
    needName: "“{name}” connection",
    needUnchecked: "Check the connection settings and test again.",
    needsFix:
      "Open the connection in Workflow Studio, fill it in, then press “Test connection”. The app sees the change within a minute.",
    openStudio: "Open {name}",
    noStudio:
      "Workflow Studio isn't set up here yet. An admin sets the workflows up as SETUP.md describes.",
    runtimeOff:
      "Automatic tasks are paused, including reading calls and sending reminders. Ask an admin to restart them.",
    automatic: "automatic grant tasks",
    forAdmin: "For the admin",
    tasks: {
      "find facts": "finding company facts",
      "read evidence": "reading evidence",
      morning: "checking sources and suggesting calls",
      "read call": "reading calls",
      "refresh application": "updating applications",
      match: "checking matches",
      draft: "drafting answers",
      review: "reviewing applications",
      "give back to the vault": "sending lessons to the vault",
      remind: "sending reminders",
    },
    aiPaused:
      "Reading calls, finding facts, checking matches, drafting and review are paused. Ask an admin to check the AI service.",
    limited:
      "Some automatic tasks may run twice, use older rules or have reached the spending limit. Ask an admin to check.",
    adminSteps:
      "Check permissions and failed runs in Workflow Studio. Test the affected connections. For missing or outdated workflows, run the workflow seed as the publisher and switch on the required workflows.",
    jobProblems: {
      TRIGGER_FAILED: {
        title: "Schedule stopped",
        text: "{workflows} no longer starts on its own.",
      },
      ACCESS_DENIED: {
        title: "No access",
        text: "The publisher of {workflows} may no longer read or change the grants documents, so its jobs can't run.",
      },
      CONNECTION_MISSING: {
        title: "Connection deleted",
        text: "Restore the missing connection for {workflows} through the workflow seed.",
      },
      RUNS_FAILING: {
        title: "Runs failing",
        text: "The latest runs of {workflows} all failed.",
      },
      DUPLICATE: {
        title: "Jobs run twice",
        text: "{workflows} run the same tasks. Switch one off.",
      },
      PLAN_OUTDATED: {
        title: "Outdated",
        text: "Built from an older plan of this app: {workflows}. The next seed run rebuilds and publishes them.",
      },
    },
  },
  shell: {
    connectLabel: "Connect",
    brandShort: "Grants",
    sidebarLabel: "Grant Management sidebar",
    pagesLabel: "Grant Management pages",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    menuLabel: "Grant Management menu",
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
    fullView: "Full view",
    exitFullView: "Exit full view",
    addCall: "Add call",
    closeDialog: "Close dialog",
    backToApp: "Back to Grant Management",
    connectHome: "Connect home",
    renownProfile: "Renown profile",
    connectSettings: "Connect settings",
    createDrive: "Create New Drive",
    appearance: "Appearance",
    otherAppNote: "This offline preview includes Grant Management only.",
    newDriveNote: "New drives are created in Connect.",
    otherAppSuffix: " is another app in Connect.",
    noCompanyYet: "No company yet",
    itemsSuffix: "items",
  },
  server: {
    signIn: "Sign in to do this.",
    notSignedIn: "Please sign in to see this.",
    forbidden:
      "You are signed in, but you don't have access to do this. Ask an admin for access.",
    // {what} says what we couldn't do: "load this", "save this change".
    offline: "We couldn't {what}. Check your connection and try again.",
    busy: "We couldn't {what}. Please try again in a moment.",
    rejected: "The change was refused.",
    noServer:
      "We couldn't find where this drive is kept. Reload the page and try again.",
    noVaultServer:
      "We couldn't find the knowledge vault. Open the vault's drive once, then try again.",
    noVaultRoute: "The knowledge vault isn't available here yet.",
    noFileStore:
      "Files can't be stored here yet. Ask whoever looks after your workspace.",
  },
  drive: {
    noContents:
      "We couldn't load what is in this drive. Reload the page and try again.",
    unavailableTitle: "We couldn't find this drive",
    unavailableBody:
      "Grant Management works only in a drive that is kept online. Check your connection and reload the page. If this drive is kept only in this browser, open one that you share with your team.",
    problemTitle: "This drive could not be loaded",
    readOnly:
      "You can view this drive but not change it. Ask an admin for edit access.",
    loading: "Loading this drive…",
    noServer: "This drive isn't kept online, so nothing can be saved in it.",
    setUpFailed:
      "Some of the drive's setup could not be finished. Reload to try again.",
    notIndexedTitle: "Calls and daily jobs don't work in this drive",
    notIndexedBody:
      "Now, Calls and the daily jobs work only in drives made for Grant Management. This drive was made for another app, so here you can keep companies, evidence and applications, but no call is watched, read or suggested. Make a drive for Grant Management, or ask an admin.",
  },
  access: {
    addressRequired: "Type a wallet address.",
    addressInvalid:
      "A wallet address starts with 0x, followed by 40 letters a–f and digits.",
    notSignedIn: "You are signed out. Sign in and try again.",
    httpStatus: "The drive answered {status}.",
    unsaid: "Refused without a reason",
    notFound: "This drive was not found.",
    viewOnly:
      "You can view this space but not change it. Ask an admin of the space for access to edit.",
    you: "you",
    levels: {
      READ: "View",
      WRITE: "Edit",
      ADMIN: "Manage",
    },
    signInTitle: "Sign in to open this space",
    signInBody:
      "This space is protected, so it needs to know who you are. Signing in uses your Renown identity: no password, and only your wallet address is shared.",
    // A hyphen that keeps "sign-in" on one line.
    endedTitle: "Your sign\u2011in has run out",
    endedBody:
      "Sign in again to go on. Nothing is lost: everything is as you left it.",
    signInAgain: "Sign in again",
    noAccessTitle: "You don't have access to this space yet",
    noAccessBody:
      "Send this address to an admin of the space. Once they add you in Settings, under Access, reload this page.",
    copyAddress: "Copy address",
    copied: "Copied",
    copyFailed: "Copy failed",
    reassure:
      "Signing in again won't change this: an admin has to add your address.",
  },
  filePreview: {
    title: "{name}",
    view: "View",
    viewNamed: "View {name}",
    loading: "Opening the file…",
    notShown:
      "This kind of file can't be shown here. Download it to open it on your computer.",
    tooLarge:
      "This file is too large to show here. Download it to open it on your computer.",
    pageNote: "Shown as the funder's page looks, with its scripts turned off.",
    docxNote:
      "Shown from the Word file. Fonts and page breaks may look a little different in Word.",
    docxCut:
      "Only the first part of this file is shown. Download it to see the whole file.",
    docxNotes: "Notes",
    docxPage: "Page {number}",
    docxPicture: "Picture",
    oldWord:
      "This is an old Word file, which can't be shown here. Download it to open it in Word.",
    download: "Download",
    zipFiles: "Files in this ZIP",
    zipEmpty: "This ZIP holds no files.",
    zipPick: "Choose a file to see it.",
    zipNested: "A ZIP inside a ZIP isn't opened here. Download it to open it.",
    zoom: "Zoom",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    zoomReset: "Reset zoom, now {percent}%",
    zoomResetTitle: "Reset zoom",
  },
  fileDrop: {
    drop: "Drop files here",
    dropOne: "Drop a file here",
    or: "or",
    choose: "choose files",
    chooseOne: "choose a file",
    dropNow: "Drop to add",
    remove: "Remove {name}",
    chosen: "Chosen files",
    notAccepted: "{names} can't be read here, so it was left out.",
  },
  common: {
    confirmed: "Confirmed",
    unconfirmed: "Unconfirmed · proposed",
    draftedUnconfirmed: "Drafted · unconfirmed",
    aiEditedNote: "Edited by",
    seenOn: "Seen",
    pageLabel: "Page",
    vaultFrom: "from",
    opensInVault: "opens in the vault",
    funderTime: "Funder time",
    bothTime: "Funder time and ours",
    timeZone: "Time zone",
    ourTime: "Our time",
    timeNotGiven: "time not given",
    noDeadline: "no deadline",
    noDeadlineNote: "Rolling call — funder set no closing date.",
    changedInVersion: "Changed in version {version}",
    daysLeft: "days left",
    dayLeft: "day left",
    dueToday: "Due today",
    daysOverdue: "days overdue",
    dayOverdue: "day overdue",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    confirm: "Confirm",
    back: "Back",
    open: "Open",
    edit: "Edit",
    add: "Add",
    remove: "Remove",
    of: "of",
    loading: "Loading Grant Management…",
    signInNotice: "Sign in to save changes that need your signature.",
    reasonRequired: "Enter a short reason before continuing.",
    noUndoNotice: "Decisions and confirmations are permanent records. No undo.",
    tryAgain: "Try again",
    close: "Close",
    showAll: "Show all {n}",
    showFewer: "Show fewer",
    didNotFinish: "Didn't finish. Try again.",
    foundByAi: "Found by AI",
    expiresInDays: "Expires in {n} days",
    expiresTomorrow: "Expires tomorrow",
    expiresToday: "Expires today",
    expiredYesterday: "Expired yesterday",
    expiredDaysAgo: "Expired {n} days ago",
  },
  // What the knowledge vault made of what we gave it, and links that open it.
  vault: {
    heading: "In the vault",
    opensHere:
      "Opens in the vault app in this window. Back brings you here again.",
    sourceKind: "Source",
    notesOne: "The vault made one note from it.",
    notesMany: "The vault made {count} notes from it.",
    notesSome:
      "The vault made {count} notes from it. The first {shown} are here; the source shows them all.",
    noNotesYet:
      "No notes yet. The vault makes them once its pipeline has read the source.",
    reading: "Looking for the notes the vault made…",
    unreadable:
      "The vault didn't answer, so its notes can't be listed. The source still opens.",
    checkAgain: "Check again",
    inVault: "In the vault",
    inVaultOf: "Open what {title} gave back, in the vault",
  },
  // The words of each value in the domain's lists. ui/vocabulary.ts gives each its tone and icon.
  vocabulary: {
    applicationStages: {
      CONSIDERING: {
        label: "Considering",
        description:
          "Checking whether the company meets every rule before committing time.",
      },
      NO_GO: {
        label: "No-go",
        description:
          "Decided not to apply, with a recorded reason from a decider.",
      },
      MISSED: {
        label: "Missed",
        description:
          "The deadline passed before submission; record why so future planning improves.",
      },
      PREPARING: {
        label: "Preparing",
        description:
          "Drafting answers, gathering evidence and checking findings before packaging.",
      },
      SUBMITTED: {
        label: "Submitted",
        description:
          "Sent to the funder, or shown as Handed to the lead when applying as a partner.",
      },
      ANSWERING: {
        label: "Answering a request",
        description:
          "The funder asked for clarification or extra documents with a short deadline.",
      },
      DECIDED: {
        label: "Decided",
        description:
          "The funder issued a final decision: funded or not funded.",
      },
      WITHDRAWN: {
        label: "Withdrawn",
        description: "Stopped by the company after starting preparation.",
      },
    },
    rowStates: {
      OPEN: {
        label: "To do",
        description: "Required item has not been drafted or attached yet.",
      },
      ASKED: {
        label: "Question for you",
        description:
          "Waiting for one person to answer a question only they know.",
      },
      DRAFTED: {
        label: "Drafted",
        description:
          "Unconfirmed draft; a person must review and confirm it before packaging.",
      },
      CONFIRMED: {
        label: "Confirmed",
        description:
          "Reviewed and confirmed by a person as ready for the submission package.",
      },
      NOT_NEEDED: {
        label: "Not needed",
        description: "Does not apply to our company or role for this call.",
      },
    },
    profileChanges: {
      NEW: { label: "New", description: "The profile doesn't say this yet." },
      CHANGED: {
        label: "Changed",
        description: "The vault now says it differently.",
      },
      GONE: {
        label: "No longer true?",
        description: "The vault no longer supports this line.",
      },
    },
    conditionOutcomes: {
      MET: {
        label: "Met",
        description: "Confirmed company facts satisfy the funder's exact rule.",
      },
      NOT_MET: {
        label: "Not met",
        description:
          "Current facts show the company does not satisfy this rule.",
      },
      NOT_KNOWN: {
        label: "Not known",
        description:
          "Required facts are missing or unconfirmed; check before deciding.",
      },
      TO_DECLARE: {
        label: "Signer declares",
        description:
          "Cannot be proven from records alone; an authorized signer must declare it.",
      },
      TO_DO: {
        label: "To do",
        description:
          "A step or a promise any applicant can still make. It never stands in the way.",
      },
    },
    makers: {
      CODE: {
        label: "Checked by code",
        description:
          "Calculated directly from structured facts, dates or budget rules.",
      },
      MODEL: {
        label: "Written by AI",
        description:
          "Generated by an AI model. Stays marked as AI even after a person edits it.",
      },
      PERSON: {
        label: "Person",
        description:
          "Entered, edited or confirmed directly by a named team member.",
      },
    },
    aiRules: {
      NOT_STATED: {
        label: "Not stated",
        description:
          "The call documents do not state an AI rule yet. Confirm before using AI.",
      },
      ALLOWED: {
        label: "AI allowed",
        description:
          "Funder permits AI help; every value still requires human confirmation.",
      },
      DISCLOSE: {
        label: "AI must be disclosed",
        description:
          "AI help is permitted only when declared in the application.",
      },
      BANNED: {
        label: "AI banned",
        description:
          "Funder forbids AI drafting or review. Do not paste AI text anywhere.",
      },
    },
    findingStates: {
      OPEN: {
        label: "Open",
        description:
          "Check issue still needs a fix or a dismissal with a recorded reason.",
      },
      FIXED: {
        label: "Fixed",
        description: "Resolved in the application and verified.",
      },
      DISMISSED: {
        label: "Dismissed",
        description:
          "Accepted as written with a recorded reason from a person.",
      },
    },
    standings: {
      STRONG: {
        label: "Strong",
        description: "The reviewer found words of ours that prove it.",
      },
      WEAK: {
        label: "Weak",
        description: "We only claim it, or we leave a gap.",
      },
      MISSING: {
        label: "Missing",
        description: "Nothing in the package speaks to it.",
      },
      NOT_JUDGED: {
        label: "Not judged",
        description: "The review gave no sound answer on it.",
      },
    },
    findingSerious: {
      label: "Serious",
      description: "The reviewer says it could sink the application.",
    },
    findingBlocking: {
      label: "Blocks the package",
      description:
        "Fix the fault, then run the checks again. The finding closes only when the checks no longer report it, and the package to submit waits until then.",
    },
    callStatuses: {
      UPCOMING: {
        label: "Upcoming",
        description:
          "Published ahead of opening; submissions are not open yet.",
      },
      OPEN: {
        label: "Open",
        description: "Currently open for applications until the closing date.",
      },
      CLOSED: {
        label: "Closed",
        description: "The submission deadline has passed.",
      },
      CANCELLED: {
        label: "Cancelled",
        description: "The funder cancelled or withdrew this call.",
      },
    },
    sourceProblems: {
      UNREACHABLE: {
        label: "Couldn't reach it",
        description:
          "Network request timed out or failed when checking this source.",
      },
      REFUSED: {
        label: "Refused us",
        description:
          "The source rejected our request or blocked automated access.",
      },
      EMPTY: {
        label: "Came back empty",
        description:
          "The source returned zero items. Treated as a failure, never as no new calls.",
      },
      FAR_FEWER: {
        label: "Far fewer calls than usual",
        description:
          "Returned count dropped sharply below normal; feed structure may be broken.",
      },
      UNREADABLE: {
        label: "Couldn't read it",
        description: "The source page or feed could not be parsed cleanly.",
      },
    },
    roles: {
      ALONE: {
        label: "Alone",
        description: "One company applies and submits directly to the funder.",
      },
      LEAD: {
        label: "Lead of a group",
        description:
          "Our company leads a consortium and submits the combined package.",
      },
      PARTNER: {
        label: "Partner",
        description:
          "Another organization leads; we prepare our share and hand it to the lead.",
      },
    },
    requirementKinds: {
      ANSWER: {
        label: "Answer",
        description: "Written response to a question or narrative section.",
      },
      DOCUMENT: {
        label: "Document",
        description:
          "Supporting file attached from company evidence or project records.",
      },
      DECLARATION: {
        label: "Declaration",
        description: "Formal statement signed by an authorized company signer.",
      },
      BUDGET: {
        label: "Budget",
        description:
          "Project cost lines, own share and requested grant amount.",
      },
    },
    evidenceKinds: {
      REGISTER_EXTRACT: {
        label: "Company register extract",
        description:
          "Official registry extract listing legal entity details and directors.",
      },
      ACCOUNTS: {
        label: "Annual accounts",
        description:
          "Filed financial statements proving turnover and balance sheet.",
      },
      TAX_CERTIFICATE: {
        label: "Tax clearance certificate",
        description:
          "Time-limited certificate confirming taxes and social dues are paid.",
      },
      OFFER: {
        label: "Supplier quote",
        description:
          "Written price quotation supporting a planned budget line.",
      },
      CONTRACT: {
        label: "Signed contract",
        description: "Executed customer, partner or supplier agreement.",
      },
      LETTER: {
        label: "Support or partner letter",
        description:
          "Signed letter of intent, support or consortium commitment.",
      },
      CV: {
        label: "Team member CV",
        description: "Qualifications and experience summary for project staff.",
      },
      EMPLOYMENT_FORM: {
        label: "Employment record",
        description: "Official record confirming staff headcount or payroll.",
      },
      FILLED_FORM: {
        label: "Filled application form",
        description: "Completed funder form ready for review or signing.",
      },
      SIGNED_FORM: {
        label: "Signed declaration",
        description: "Signed honor declaration or official funder form.",
      },
      PAST_APPLICATION: {
        label: "Past grant application",
        description: "Earlier application stored for factual reference.",
      },
      FUNDER_LETTER: {
        label: "Letter from a funder",
        description:
          "Official award, rejection or clarification notice from a funder.",
      },
      OTHER: {
        label: "Other evidence",
        description:
          "Supporting file outside the standard evidence categories.",
      },
    },
    companySizes: {
      MICRO: {
        label: "Micro",
        description:
          "Under 10 staff and turnover or balance sheet under €2,000,000.",
      },
      SMALL: {
        label: "Small",
        description:
          "10 to 49 staff and turnover or balance sheet under €10,000,000.",
      },
      MEDIUM: {
        label: "Medium",
        description: "50 to 249 staff and turnover under €50,000,000.",
      },
      LARGE: {
        label: "Large",
        description: "250 or more staff, or above medium financial limits.",
      },
    },
    factKeys: {
      NAME: "Legal name",
      TAX_NUMBER: "Tax number",
      REGISTRATION_NUMBER: "Registration number",
      PARTICIPANT_CODE: "Participant code (PIC)",
      COUNTRY: "Country",
      REGION: "Region",
      ADDRESS: "Address",
      LEGAL_FORM: "Legal form",
      REGISTERED_ON: "Registered on",
      MAIN_ACTIVITY: "Main activity",
      SIZE: "Company size",
      EMPLOYEES: "Employees",
      TURNOVER: "Annual turnover",
      BALANCE_SHEET_TOTAL: "Balance sheet total",
      SHARE_CAPITAL: "Share capital",
      RESEARCH_STAFF: "Research staff",
      CODE_PAGE: "GitHub page",
      OTHER: "Other",
    },
    sourceKinds: {
      EVIDENCE: "Evidence file",
      VAULT: "Knowledge vault",
      CALL: "Call",
      WEB: "Web page",
      PERSON: "Person",
    },
  },
  errors: {
    notSaved: "The change was not saved.",
    rejectedFallback: "The change was rejected.",
    signInRequired: "Sign in to do this.",
    deciderOnly: "Only a person who may decide can do this.",
    matchJobOnly: "Only a job can report a match.",
    listedPersonOnly: "Only a person on the people list can do this.",
    nobodyMayDecide:
      "At least one person must have an address and be allowed to decide.",
    expiresBeforeIssue: "Expiry date cannot be earlier than the issue date.",
    uploadConflict:
      "An earlier upload of this same file isn't finished yet. Wait a minute, then upload it again.",
    uploadTooLarge: "The file is too large to be stored here.",
    uploadChanged:
      "The file changed while it was being sent. Choose it again, then upload it once more.",
    uploadCancelled: "The upload was stopped. Nothing was saved.",
    // One sentence for every error the six models declare, by the error's name.
    refusals: {
      NotAllowed: "Only a person who may decide can do this.",
      NobodyMayDecide:
        "At least one person must have an address and be allowed to decide.",
      NoSigner: "Sign in to do this.",
      CallAlreadySet: "This application already belongs to a call.",
      WrongStage:
        "This can't be done at the application's current stage. Reload to see where it stands.",
      DeadlinePassed:
        "That date doesn't fit the deadline. A decision can't be due after the deadline, and a missed application reopens only with a later deadline.",
      AiNotAllowed:
        "AI can't be used here. The application's AI rule must be allowed or disclose, and the funder must not ban AI.",
      HeldByPerson:
        "A person confirmed, wrote or judged this, so a job can't change it.",
      NoSource:
        "A source is needed: every statement a model wrote, and every judgement of met or not met, must say where it comes from.",
      ReasonRequired: "Give the reason first.",
      ReadingNotChecked:
        "Before a go, a person must confirm our reading of the call's current version.",
      NoBrief: "Write the brief before confirming it.",
      BriefNotConfirmed:
        "A person must confirm the brief before anything is drafted.",
      NotPartner: "Only a partner's application holds items asked by the lead.",
      ItemNotFound: "That item is no longer there. Reload to see the latest.",
      RowChanged:
        "This item changed while you were editing. Review the latest version before saving.",
      RowNotFound: "That row is no longer there. Reload to see the latest.",
      NoQuestion: "This row holds no question to answer.",
      EmptyRow: "Add a statement or evidence to the row before confirming it.",
      NotAskedFor:
        "This row isn't asked for: it is marked not needed, or the role we apply in doesn't ask for it.",
      RowIsMandatory: "A mandatory row can't be skipped.",
      InvalidAmount: "That amount isn't valid. An amount can't be negative.",
      InvalidRange:
        "Check the amounts. None can be negative, and the lowest can't be above the highest.",
      LineNotFound:
        "That budget line is no longer there. Reload to see the latest.",
      DuplicateId:
        "Something with the same id is already there. Reload, then try again.",
      PackageNotFound:
        "That package is no longer there. Reload to see the latest.",
      WrongPackagePurpose:
        "That package was built for another step. Use a package built for this one.",
      PackageOutdated:
        "The application changed after this package was built. Build a new one.",
      FindingNotFound:
        "That finding is no longer there. Reload to see the latest.",
      BlockerStaysOpen:
        "A blocking finding closes only when the checks run again and no longer report it.",
      NotChecked: "Run the checks again before building the package to submit.",
      BlockersOpen:
        "A blocking finding is open. Fix it and run the checks again.",
      RowsNotConfirmed:
        "Confirm every mandatory row, and every row the funder's open requests name, first.",
      AlreadyAnswered:
        "A request from the funder is recorded, so the submission stands. If the request was recorded by mistake, remove it first.",
      NothingAsked: "Name at least one row that answers the request.",
      DueBeforeReceived: "A request can't be due before it was received.",
      RequestNotFound:
        "That request is no longer there. Reload to see the latest.",
      RequestAnswered: "The request is already answered, so it stays as it is.",
      AlreadyRejected:
        "A person rejected the proposed result. Only a decider records the result now.",
      NothingProposed: "No result is proposed.",
      NotFunded: "Files are kept longer only after a funded result.",
      LessonNotFound:
        "That lesson is no longer there. Reload to see the latest.",
      PartNotAllowed:
        "A part can't go back to the vault as it is. Reload to see what may go.",
      NothingIncluded: "Keep at least one part, or don't give anything back.",
      NothingApproved: "Nothing has been approved to give back yet.",
      WriteBackSent:
        "This was already sent to the vault, so it stays as it is.",
      WriteBackChanged:
        "A person approved what goes back again, so this send no longer counts.",
      DateNotFound:
        "That date is no longer on the call. Reload to see the latest.",
      NoFile: "There is no file for this yet. Add the file first.",
      FileNotFound:
        "That file is no longer on the call. Reload to see the latest.",
      NoFileToRead: "Add a file of the call before asking for a reading.",
      NotAsked:
        "No reading is waiting, or it was answered since. Reload to see the latest.",
      ReadingTaken: "The call is already being read. Wait for that reading.",
      DuplicateNumber:
        "Two items would share a number. Give each item its own number.",
      MissingWords: "Every item must quote the call's exact words.",
      InvalidRate: "Enter each funding rate as a number from 0 to 100.",
      DuplicateSize: "Give each company size one funding rate.",
      TooMany:
        "The call holds too many past awards. Keep the most relevant ones.",
      EnglishWithoutBasis:
        "The translation came without what it translates. The next morning's run tries again.",
      WrongValueType:
        "That value doesn't have the form this fact needs. Check it and try again.",
      ConfirmedFactDiffers:
        "A person confirmed another value for this fact. Remove that fact before setting another value.",
      FactNotFound: "That fact is no longer there. Reload to see the latest.",
      ProfileLineInvalid:
        "What the company does needs between 1 and 30 lines, each with words and a source.",
      NoProposal:
        "Somebody has already answered this. Reload to see the latest.",
      AwardNotFound: "That award is no longer there. Reload to see the latest.",
      SignerNotFound:
        "That signer is no longer there. Reload to see the latest.",
      AlwaysPrivate:
        "A CV or an employment form is always confidential and personal, and keeps its kind. Upload it again under the right kind.",
      ExpiresBeforeIssue: "Expiry date cannot be earlier than the issue date.",
      PersonNotFound:
        "That person is no longer on the list. Reload to see the latest.",
      NothingToKeep: "Give a document or a text to keep.",
      KeptItemNotFound:
        "That item is no longer kept from models. Reload to see the latest.",
    },
  },
  firstRun: {
    title: "Set up your grants workspace",
    subtitle:
      "Track funding calls, decide which to pursue and prepare applications together.",
    decider: "First decider",
    company: "Company",
    done: "Complete",
    formTitle: "Who can make decisions?",
    explanation:
      "Choose the first person who can approve applications and manage the team. They can add more deciders in Settings.",
    existingSettingsNote:
      "This team has no decider yet. Choose someone who can approve applications and manage the team.",
    signInWarning:
      "Sign in with Renown to use your address, or enter the decider’s 42-character address starting with 0x.",
    companyTitle: "Which company is applying?",
    companyNote:
      "In Company, add the applicant and its details. You can reuse these facts when checking calls and preparing applications.",
    companyAction: "Open Company",
    nameLabel: "Name",
    namePlaceholder: "e.g. Marta Silva",
    addressLabel: "Ethereum address",
    addressPlaceholder: "0x...",
    addressHint:
      "Enter the decider’s 42-character address starting with 0x. It identifies who signs a decision.",
    emailLabel: "Email (optional)",
    emailPlaceholder: "name@company.example",
    submit: "Add decider and continue",
    submitAddFirst: "Add first decider",
    nameRequired: "Enter a name.",
    invalidAddress: "Enter a valid 42-character 0x Ethereum address.",
    invalidEmail: "Enter a valid email address, or leave it blank.",
    personInvalid:
      "Check the name, address and email: the settings can't take them as they are.",
  },
  aiBanner: {
    bannedTitle: "AI banned by funder",
    bannedBody:
      "AI drafting and AI review are off for this call. Do not paste AI-generated text into any field.",
    bannedReminder: "Reminder: do not paste AI text into this answer.",
    discloseTitle: "AI must be disclosed",
    discloseBody:
      "Every statement written by AI stays marked even after you edit it, and is listed in the funder's AI disclosure box.",
    allowedTitle: "AI allowed",
    allowedBody:
      "AI may draft and check text, but every value stays unconfirmed until a person agrees to it.",
    notStatedTitle: "AI rule not stated in call",
    notStatedBody:
      "The call guide did not state an AI rule. Confirm the funder's rule before using AI tools.",
  },
  now: {
    title: "Now",
    subtitle: "Decisions, deadlines and requests for your team.",
    decisions: "Decisions",
    followUp: "Follow-up",
    retries: "Unfinished requests",
    inProgress: "In progress",
    inProgressSlow:
      "Taking longer than usual. We don't know why yet; open it to ask again.",
    nothingWorkingBody:
      "No decision, question or deadline is waiting. What was asked is still being worked on, under In progress.",
    waitingStoppedMany: "{count} requests can't run right now",
    waitingOnThis: "Waiting because of this:",
    lastNoGo: "Last time, on {day}, we said no: “{reason}”",
    factsBlocked: "The company's facts can't be found right now",
    fileReadingBlocked: "The file can't be read right now",
    writeBackBlocked: "The write-back can't be sent right now",
    sourceIssues: "Source issues",
    settingsLink: "Manage sources",
    quickAction: {
      DECISION_OVERDUE: "Decide",
      SUGGESTION: "Review call",
      CONTRACT_DATE_NEEDED: "Set date",
      EVIDENCE_EXPIRING: "Update file",
      ERASURE_NEEDED: "Check erasure",
      REVIEW_STOPPED: "Open review",
      DRAFT_STOPPED: "Open answers",
      WRITE_BACK_FAILED: "Open to retry",
      READING_FAILED: "Open call",
      REQUEST_NOT_FINISHED: "Open to retry",
      QUESTION: "Answer",
      FUNDER_REQUEST: "Respond",
      PROPOSED_RESULT: "Check result",
    },
    explain: "Explain",
    reviewDeadline: "Decision due",
    expiredOn: "Expired",
    fileExpires: "Expires",
    missedOn: "Closed",
    retryTask: {
      FACTS: "Find company facts",
      READING: "Read call",
      MATCH: "Check match",
      REVIEW: "Review package",
      REFRESH: "Refresh application",
      DRAFT: "Draft answers",
      FILE_READING: "Read evidence",
      FETCH: "Fetch files",
      WRITE_BACK: "Give back to the vault",
    },
    activeApplications: "Open applications",
    questions: "Open questions",
    comingUp: "Coming up",
    chooseSources: "Choose sources",
    replyDue: "Reply due",
    closing: "Call closes",
    expiry: "File expires",
    oneThingFirst: "Up next",
    overdueBadge: "Overdue decision",
    funderRequests: "Funder requests",
    proposedResults: "Proposed results to confirm",
    missedGrants: "Missed grants to explain",
    openQuestions: "Questions for you",
    suggestions: "Suggested calls",
    failedSources: "Failed sources",
    lastWorked: "Last worked",
    aiLimitTitle: "Monthly AI spending limit reached",
    aiLimitNote:
      "Reading calls, finding suggestions, AI drafting and AI review are paused until next month or until a decider raises the limit in Settings.",
    externalUndoTitle: "Change undone outside Grant Management",
    externalUndoNote:
      "An operation was undone through Connect revision history. Review the affected item and confirm its current value.",
    addCallTitle: "Add a call",
    addCallByLink: "Call web link",
    addCallByFile: "Or add the call's files",
    addCallSubmit: "Read call",
    turnDownTitle: "Turn down suggestion",
    turnDownPrompt: "Why should we skip this call?",
    turnDownAction: "Turn down",
    explainMissedTitle: "Explain missed grant",
    explainMissedPrompt: "Why did we miss this deadline?",
    explainMissedAction: "Save explanation",
    confirmResultAction: "Confirm result",
    reviewCallAction: "Open call to decide",
    openSettingsAction: "Open Settings",
    powerBdLeadsTitle: "Leads in Power BD",
    powerBdLeadsOne: "1 funding lead in Power BD is not in this drive yet.",
    powerBdLeadsMany:
      "{count} funding leads in Power BD are not in this drive yet.",
    powerBdLeadsAction: "Choose leads",
    markReviewedAction: "Mark reviewed",
    loading: "Loading what needs you…",
    retry: "Try again",
    showingOlder: "This list could not be refreshed. It may be out of date.",
    nothingFirstTitle: "Nothing needs you right now",
    nothingFirstBody: "No decision, request, question or deadline is waiting.",
    overdueHeading: "Overdue decisions",
    byModel: "Why a model suggests it",
    decisionDue: "Decision due {day}",
    forCompany: "For {company}",
    noFailedSources: "No watched source reports a problem.",
    nothingFits:
      "No call fits well enough to suggest. Suggestions are made again each morning, after the sources are read.",
    scanOne:
      "Last scan {when}: the watched source listed {listed}, {found} new.",
    scanMany:
      "Last scan {when}: {sources} watched sources listed {listed}, {found} new.",
    callCount: { one: "1 call", many: "{count} calls" },
    suggestionsOff:
      "Suggestions are off, so no call is put forward here. A person who may decide can turn them on in Settings, under “{section}”.",
    noUndoHere:
      "Grant Management can't undo this for you. Open the item and set the value it should have.",
    turnDownNote:
      "Turning down a suggestion is a no-go decision. It needs a person who may decide, and a reason. The call stays findable.",
    turnDownDone: "Recorded as a no-go.",
    explainMissedNote:
      "The reason is kept with the application, so the next plan can avoid it.",
    explainMissedDone: "Explanation saved.",
    kinds: {
      FUNDER_REQUEST: "Funder request",
      DECISION_OVERDUE: "Overdue decision",
      CUT_OFF: "Deadline close",
      DECIDE_BY: "Decision due soon",
      PROPOSED_RESULT: "Result to check",
      MISSED_TO_EXPLAIN: "Missed, not explained",
      EXPIRED: "Evidence expired",
      EXPIRING: "Evidence expires soon",
      ERASURE_NEEDED: "Admin erasure needed",
      CONTRACT_DATE_NEEDED: "Contract date needed",
      REVIEW_STOPPED: "Review stopped",
      DRAFT_STOPPED: "Draft stopped",
      WRITE_BACK_FAILED: "Write-back failed",
      READING_FAILED: "Reading failed",
      QUESTION: "Question for you",
      SUGGESTION: "Suggested call",
      SOURCE_FAILED: "Source failed",
      WATCH_NOT_RUN: "Watch has not run",
      AI_LIMIT_REACHED: "AI limit reached",
      AI_NOT_WORKING: "AI jobs can't run",
      JOBS_NOT_SET_UP: "Grant jobs aren't set up",
      JOBS_OUT_OF_DATE: "Grant jobs run an older version",
      REQUEST_NOT_FINISHED: "Didn't finish",
      UNDO: "Undone elsewhere",
    },
    words: {
      someone: "Someone",
      someCompany: "a company",
      untitledCall: "Call without a title yet",
      untitledFile: "A personal file",
      untitledCompany: "A company",
      untitledSource: "A source",
      watchTitle: "Watch",
      decisionOverdue: "A decider must record Go or No-go and give a reason.",
      suggestedBecause: "Suggested because: {because}",
      decideBy: "The go or no-go is due on {day}.",
      cutOff: "The call closes soon and the application has not been sent.",
      proposedResult:
        "A job found a winners list that names {company}, on {at}. Check it before you record the result.",
      missed: "The deadline passed without a submission. Say why, once.",
      expired: "This file expired on {day}, and an open application uses it.",
      expiring: "This file expires on {day}.",
      oneMoreQuestion: "And 1 more question.",
      moreQuestions: "And {count} more questions.",
      sourceLastWorked: "Last worked {at}.",
      sourceNeverWorked: "It has never worked.",
      watchLate:
        "Watch has not checked a source since {at}. It should run every day, so new calls may be missing.",
      watchNever:
        "Watch has never checked a source. It should run every day, so new calls may be missing.",
      contractDate:
        "Enter the date until which the contract requires you to keep personal files.",
      aiLimit:
        "This month's AI spending has reached the limit. Reading calls, finding suggestions, drafting and review by AI are paused. Work by hand stays open.",
      aiNotWorking: {
        KEY_REFUSED:
          "Since {at} the AI service refuses the key the jobs use. Reading calls, finding facts, drafting and review stop until an admin pastes a working key into “OpenRouter API key” in the Grants connection (Workflows drive). Work by hand stays open.",
        NO_CREDIT:
          "Since {at} the AI service account has no credit left. Reading calls, finding facts, drafting and review stop until an admin adds credit. Work by hand stays open.",
        MODEL_NOT_FOUND:
          "Since {at} the AI service doesn't know the model the jobs ask for. Reading calls, finding facts, drafting and review stop until an admin corrects the model name of the Grants connection in Workflow Studio. Work by hand stays open.",
      },
      jobsPaused: "Paused work includes {names}. Ask an admin to restart it.",
      jobsOutdated:
        "Updates are pending for {names}. Ask an admin to update these tasks.",
      notFinished: {
        REFRESH: "Checking the conditions didn't finish. Try again.",
        DRAFT: "Drafting didn't finish. Try again.",
        MATCH: "The match check didn't finish. Try again.",
        REVIEW: "The review didn't finish. Try again.",
        FILE_READING: "Reading this file didn't finish. Try again.",
        FACTS: "Looking for company facts didn't finish. Try again.",
        READING: "Reading the call didn't finish. Try again.",
        FETCH: "Fetching the call's files didn't finish. Try again.",
        WRITE_BACK:
          "Sending the write-back to the vault didn't finish. Approve it again.",
      },
      notFinishedOther: "A request didn't finish. Try again.",
      askedAt: "Asked {at}.",
      undone:
        "{who} undid a change here on {at}, outside Grant Management. Check the current value.",
      redone:
        "{who} brought back an undone change here on {at}, outside Grant Management. Check the current value.",
    },
    actions: {
      answerRequest: "Answer the request",
      decide: "Open call to decide",
      openApplication: "Open application",
      checkResult: "Check the result",
      open: "Open",
      updateEvidence: "Update evidence",
      answerQuestion: "Answer question",
      openCall: "Open call",
      openSettings: "Open Settings",
      tryAgain: "Open to try again",
      review: "Open to review",
    },
    addCall: {
      duplicate: "This drive already has a call with this link.",
      openExisting: "Open existing call",
      anyway: "Add anyway",
      keepOpen: "Please wait. The call will open when adding finishes.",
      intro:
        "Give the call's link, its files, or both. We keep the files, read them, and start an application to consider.",
      companyLabel: "Company that would apply",
      noCompany:
        "Add a company first. An application always belongs to a company.",
      linkInvalid: "Enter a full web link that starts with https://.",
      needOne: "Give a link or choose a file.",
      linkHint: "https://",
      fileNote:
        "PDF, Word (DOCX), Excel (XLSX), a saved web page, Markdown, text or CSV, or a ZIP of them.",
      retry: "Try again from this step",
      retryNote:
        "Trying again goes on with the call already made, so no second call is created.",
      working: "Adding the call…",
      steps: {
        CREATE_CALL: "Creating the call…",
        UPLOAD: "Sending the file…",
        ADD_FILE: "Adding the file to the call…",
        ASK_READING: "Asking for a reading…",
        CREATE_APPLICATION: "Creating the application…",
        SET_CALL: "Tying the application to the call…",
      },
      failed: {
        CREATE_CALL: "The call was not created.",
        UPLOAD: "The call was created, but the file was not sent.",
        ADD_FILE: "The call was created, but its file was not added.",
        ASK_READING:
          "The call and its file are saved, but the reading was not asked for.",
        CREATE_APPLICATION:
          "The call is saved and a reading is asked for, but the application was not created.",
        SET_CALL:
          "The call and the application exist, but the application was not tied to the call.",
      },
      openCallAnyway: "Open the call",
      done: "The call is added. Its reading is on the way.",
      doneNotRead: "The call is added. It can't be read right now.",
    },
  },
  calls: {
    title: "Calls",
    loading: "Loading calls…",
    searchLabel: "Find a call by title, funder, programme or summary",
    searchAction: "Search",
    showLabel: "Which calls",
    showOpen: "Open",
    showRuledOut: "Ruled out",
    showClosed: "Closed",
    closedIntro:
      "Calls that are closed, cancelled or past their last deadline, the most recent first.",
    emptyClosed: "No call of this drive is over yet.",
    emptyClosedSearch: "No closed call matches these words.",
    summaryByAi: "AI summary",
    aiRule: "AI rule · {rule}",
    suggestionsOff:
      "Suggestions are off, so no call is put forward. The list is in order of deadline.",
    orderNote: "Open calls, by deadline. Suggested calls appear on Now.",
    emptyOpen: "No open call matches these words.",
    emptyOpenNoSearch:
      "No open calls yet. Add a call or choose sources in Settings.",
    emptyRuledOut: "No call is ruled out for a company of this drive.",
    emptyRuledOutSearch: "No ruled-out call matches these words.",
    ruledOutIntro:
      "These calls stay findable. Each says why a company can't apply.",
    ruledOutHeading: "Why we can't apply",
    ruledOutForSome: "Not for every company",
    deadlineUnknown: "Deadline not read yet",
    hasApplication: "Our application",
    openAction: "Open call",
    untitled: "Call without a title yet",
    unnamedCompany: "A company",
    notRead: "Not read yet",
    readingFailed: "Reading failed",
    upTo: "Up to {max}",
    fromTo: "{min} to {max}",
    from: "From {min}",
    noCurrency: "{amount} (currency not given)",
    limitNote: "Showing the first {count} calls. Search to narrow the list.",
    reasons: {
      failedCondition: "{company} does not meet condition {number}.",
      failedConditionUnnumbered:
        "{company} does not meet a condition of the call.",
      sameGroup:
        "{company} already applies to {other}, in the same group ({group}). The funder accepts only one of them.",
      sameGroupUnnamed:
        "{company} already applies to {other}, which this call excludes.",
      anotherCall: "another call",
      pastAward: "A past award rules {company} out: {awards}.",
      pastAwardUnnamed: "A past award rules {company} out.",
      pastAwardCondition: "See condition {number}.",
      pastAwardWithCondition: "{reason} {see}",
    },
  },
  applications: {
    title: "Applications",
    subtitle: "Every application of this drive, by stage.",
    empty:
      "No applications yet. Open a call to consider it, or add one in Calls.",
    nextLabel: "Next",
    untitled: "Application without a call title yet",
    noCompany: "No company chosen",
    suggested: "Suggested",
    openCall: "Open call",
    openApplication: "Open application",
    decisionDue: "Decision due {day}",
    noGoReason: "Reason: {reason}",
    missedWhy: "Why: {why}",
    suggestedBecause: "Suggested because: {because}",
    stageLabels: {
      handedToLead: "Handed to the lead",
      decidedFunded: "Decided · Funded",
      decidedNotFunded: "Decided · Not funded",
    },
    needs: {
      CHECK_READING: "Check our reading of the call, then decide",
      DECIDE: "Decide go or no-go",
      EXPLAIN_MISSED: "Say why the deadline was missed",
      CONFIRM_BRIEF: "Write and confirm the project brief",
      ANSWER_QUESTIONS: {
        one: "Answer 1 question",
        many: "Answer {count} questions",
      },
      CONFIRM_ROWS: { one: "Confirm 1 item", many: "Confirm {count} items" },
      FIX_FINDINGS: {
        one: "Fix 1 blocking finding, then run the checks again",
        many: "Fix {count} blocking findings, then run the checks again",
      },
      BUILD_PACKAGE: "Build the package to submit",
      SUBMIT: "Submit, then record the submission",
      ANSWER_REQUEST: {
        one: "Answer the funder's request",
        many: "Answer {count} funder requests",
      },
      CHECK_RESULT: "Check the proposed result",
      WAIT_FOR_FUNDER: "Wait for the funder",
      SET_KEEP_FILES: "Set how long the contract says files must be kept",
      NOTHING: "Nothing to do",
    },
  },
  steps: {
    DONE: "Done:",
    CURRENT: "Current step:",
    LATER: "Later:",
  },
  match: {
    verdict: {
      MATCH: "MATCH",
      NO_MATCH: "NO MATCH",
      UNSURE: "NOT SURE YET",
    },
    check: "Check match",
    checking: "Checking the match…",
    late: "The match check didn’t finish.",
    caption:
      "The verdict covers whether the company’s technology suits the grant, what both sides gain, the money included, and the conditions. It doesn’t predict your chances of winning.",
    excluded:
      "The application is marked Excluded. Check the exclusion before deciding.",
    disagreement:
      "A person judged a condition differently. Check the condition before deciding.",
    roleChanged: "This check was for a different applicant role.",
    readingChanged:
      "The latest reading is incomplete. This check uses an earlier reading.",
    banned:
      "AI is banned for this application, so match checks are unavailable.",
    listedOnly:
      "Only people on the application’s people list can request a match check.",
    purpose: "Call purpose",
    unsupported: "The evidence doesn’t establish this about the company.",
    summary: {
      MATCH:
        "The company’s technology suits this grant, both sides gain and no condition stands in the way.",
      NO_MATCH: "Something below stands in the way.",
      UNSURE:
        "Nothing below speaks against this grant, but something still needs proof.",
    },
    showHow: {
      CONDITION: "Show how the company meets this condition — {item}",
      PURPOSE: "Show how the company’s work suits the call’s purpose.",
      FIT: "Show which parts of the company’s technology would deliver this grant.",
      FUNDER_GAIN: "Show what the funder gains from the company’s work.",
      COMPANY_GAIN:
        "Show that this grant pays for work on one of the company’s products or plans.",
    },
    older:
      "This check was made before we tested each answer a second time. Check again for the stronger one.",
    checkedOnce:
      "The second check didn’t finish, so nobody tried to disprove these answers. Read them with care, or check again.",
    gaps: {
      NOT_MET: "You don’t meet",
      UNCLEAR: "We couldn’t confirm",
    },
    missing: {
      FIT: "Technology that can deliver this grant",
      FUNDER_GAIN: "A clear gain for the funder",
      COMPANY_GAIN: "Money for work on the company’s own products or plans",
    },
    moreGaps: "and {count} more under Reasons",
    questions: {
      FIT: "Can the company’s technology deliver it?",
      FUNDER_GAIN: "What the funder gains",
      COMPANY_GAIN: "What the company gains",
    },
    settle: {
      NO_MATCH: "What stands in the way, and what to do",
      UNSURE: "What would settle it",
    },
    proof: {
      DIRECT: "Our records say so",
      INDIRECT: "Follows from our records",
      PLAN: "Planned, not done yet",
    },
    settledBy: {
      CODE: "Checked by code",
      PERSON: "Decided by a person",
    },
    advances: "Moves forward: {name}",
    objection: "Strongest argument against",
    parts: "How the company would do it",
    part: "Part of our technology",
    does: "What it would do",
    toBuild: "Still to build",
    bothSides: "Does it work for both sides?",
    toDo: "To do if you apply",
    toDoNote: "These steps and promises don’t affect the verdict.",
    evidence: "Evidence ({count})",
    problems: {
      NO_VAULT: "No vault is named in Settings.",
      NO_CALL: "The application has no call.",
      NOT_READ: "The call hasn’t been read yet.",
      WRONG_DRIVE: "The call or company couldn’t be read in this drive.",
      AI_RULE: "The AI rule prevents this check.",
      NOT_READABLE: "Some material is missing or unavailable to the model.",
      KEPT_TEXT: "The check needs material kept from models.",
      SPENDING_LIMIT: "The monthly AI spending limit has been reached.",
      BAD_ANSWER: "The model didn’t return a usable match check.",
      MODEL_REFUSED:
        "The model service refused the request. Check the connection in Settings.",
      MODEL_FAILED:
        "The model service didn’t answer. Try again in a few minutes.",
      CHECK_FAILED:
        "The match check couldn’t finish. Check the vault and model connections and try again.",
    },
    again: "Check again",
    reasons: "Reasons",
    stale: "The call has changed since this check.",
    proposed: "Proposed by a model ({model}) on {date}",
    groups: {
      CONDITION: "Conditions",
      PURPOSE: "Purpose",
      REQUIREMENT: "Requirements",
      CRITERION: "Criteria",
    },
    item: "Call item",
    outcome: "Outcome",
    outcomes: {
      MET: "Met",
      NOT_MET: "Not met",
      UNCLEAR: "Unclear",
      TO_DO: "To do",
    },
    requirementOutcomes: {
      MET: "We have it",
      NOT_MET: "Missing",
      UNCLEAR: "Unclear",
      TO_DO: "To prepare",
    },
    criterionOutcomes: {
      MET: "Strong",
      NOT_MET: "Weak",
      UNCLEAR: "Can’t tell",
      TO_DO: "To do",
    },
    answers: { MET: "Yes", NOT_MET: "No", UNCLEAR: "Unclear", TO_DO: "To do" },
    fact: "Company fact",
    page: "page {page}",
  },
  call: {
    title: "Call",
    question: "Can we win this, as this company?",
    selectCall: "Select call",
    companyLabel: "Applying company",
    roleLabel: "Our role",
    aiRuleLabel: "AI rule",
    ownShareLabel: "Our own share",
    totalCostLabel: "Project cost",
    grantShareLabel: "Funder share",
    confirmReading: "Confirm reading",
    correctReading: "Correct reading",
    itemsTable: {
      item: "Item",
      kind: "Kind",
      needed: "Needed",
      criterion: "Criterion",
      points: "Points",
    },
    conditionsTable: {
      condition: "Condition",
      outcome: "Outcome",
      judgedBy: "Judged by",
      marks: "Marks",
    },
    conditionsHeading: "Conditions",
    pastAwardsHeading: "Past awards from this funder",
    pastAwardsEmpty: "No past awards recorded for this funder yet.",
    decisionHeading: "Go or no-go decision",
    sections: "Sections",
    overview: "Overview",
    stepCheck: "Check the call",
    stepCheckNow:
      "Check the title, dates and money against the call, then confirm the reading.",
    stepCheckDone: "Reading confirmed.",
    stepRules: "Check that we can apply",
    stepRulesNow:
      "Set the AI rule and who applies, then judge each condition: met, not met or not known.",
    stepRulesLater: "Opens once the reading is confirmed.",
    stepRulesOpen: "{count} of {total} conditions still to judge.",
    stepRulesDone: "Every condition is judged.",
    stepRulesNotKnown:
      "{count} conditions are not known yet: add the company's missing facts, or judge them by hand.",
    stepRulesNotKnownOne:
      "1 condition is not known yet: add the company's missing fact, or judge it by hand.",
    stepRulesNone:
      "No conditions were found. Add the call's conditions by hand, or open step 3 if it has none.",
    stepDecide: "Decide",
    stepDecideNow: "Go or no-go, with a reason, by {day}.",
    stepDecideNowNoDay: "Go or no-go, with a reason.",
    stepDecideLater: "Opens once the conditions are judged.",
    stepDecideDone: "Decided: {stage}.",
    stepDecideNoApplication:
      "Choose the company that applies under step 2 to decide.",
    readingLabel: "Reading",
    datesAndFiles: "Dates and files",
    requirementsLabel: "Requirements",
    criteriaLabel: "Criteria",
    historyLabel: "History",
    changesLabel: "What changed",
    chooseApplicant: "Choose company",
    noApplication: "No application yet",
    reviewReading: "Check the reading before deciding Go.",
    nextDecision: "Decide whether to apply.",
    ruleDetails: "Rule details",
    goToDecision: "Go to the decision",
    decisionReasonLabel: "Reason for decision",
    decideGo: "Decide Go — start application",
    decideNoGo: "Decide No-go",
    judgeLabel: "Set outcome",
    readingConfirmedNotice: "Reading confirmed by a person.",
    readingUnconfirmedNotice:
      "Reading is unconfirmed. Check the quoted words and dates before deciding.",
    editReadingTitle: "Correct call reading",
    editReadingSummary: "Summary of call scope",
    editReadingOwnShare: "Our own share (EUR)",
    editReadingTotalCost: "Total project cost (EUR)",

    // Loading the call
    loadingCall: "Loading the call…",
    callNotLoaded: "We couldn't load the call",
    callNotFound: "This call was not found. It may have been deleted.",
    callUnreadable:
      "We couldn't read this call. Reload the page and try again.",
    staleTitle: "This may be out of date",
    untitledCall: "Call without a title",
    unknownFunder: "Funder not read yet",
    unknownCompany: "Unknown company",
    unknownFile: "A file the call no longer lists",
    thisCompany: "this company",
    saved: "Saved.",
    tryAgain: "Try again",
    whyNotStage: "This can't be done at the application's stage.",
    savedButNoRefresh:
      "Saved. But the checks were not asked to run again: {reason}",

    // The reading
    versionLine: "Version {version} of the call",
    languagesLine: "written in {languages}",
    readingConfirmedBadge: "Reading confirmed",
    readingUnconfirmedBadge: "Reading not confirmed",
    readingNotRead:
      "Nobody has read this call's files yet. Ask for a reading under Files.",
    readingFailed:
      "The last reading failed. Check the files, then ask for a reading again.",
    /** Why the last reading failed, by the reading job's code. Shown on the Call screen and on Now. */
    readingProblems: {
      BAD_ANSWER:
        "The model's answer was cut short or not in the form asked for. A very long call can cause this. Ask for a new reading, or enter the conditions, items and criteria by hand.",
      NO_ITEMS:
        "The model found no condition, required item or criterion whose words are on the call's pages. Enter them by hand, or add the file that lists them and ask for a new reading.",
      NOTHING_TO_READ:
        "No file of the call has text to read: a link failed, or a file is a scan. Add a copy with text, such as the guide as a PDF or Word file.",
      NEEDS_BROWSER:
        "The call's page shows its text only in a browser, so there was nothing to read, and no AI was asked. Add the page as a PDF, or paste its text.",
      REFUSED:
        "The items the model read couldn't be stored. Ask for a new reading, or enter them by hand.",
      NOT_READABLE:
        "The reading wasn't allowed to send the call's files to a model. Check what is kept from models in Settings, or enter the items by hand.",
      KEPT_TEXT:
        "A file of the call quotes something kept from models, so nothing was sent. Enter the items by hand.",
      MODEL_FAILED:
        "The AI service didn't answer after three tries, or refused the request. Nothing was changed. Ask for a new reading in a few minutes.",
      SPENDING_LIMIT:
        "This month's AI spending limit was reached. Ask for a new reading once the limit allows, or raise it in Settings.",
      MODEL_REFUSED:
        "The AI service refused the key, the credit or the model name. An admin checks the Grants connection in Settings, then asks for a new reading.",
      JOB_FAILED:
        "The reading stopped before it was done. Ask for a new reading. If it stops again, an admin checks the runs of the reading workflow.",
    },
    /** A new reading failed, and the one before it still holds. */
    readingAttemptFailed:
      "The last attempt to read the call again didn't finish. The reading below is the one before it, and it still holds.",
    readingProblemOther:
      "The reading stopped without items. Ask for a new reading, or enter the conditions, items and criteria by hand.",
    leftOutTitle: "Not all of the call was read",
    leftOutBody:
      "The AI didn't read these files, or read only their first pages. Read each one yourself, add any condition, requirement or criterion it holds, then mark it checked.",
    leftOutNone: "Not read",
    leftOutNoText: "Not read: the file has no text the AI can read",
    leftOutPartOne: "Only the first page was read",
    leftOutPart: "Only the first {pages} pages were read",
    leftOutChecked: "Checked by {by}, {day}",
    leftOutOpen: "Open",
    leftOutOpenFor: "Open {name}",
    leftOutMarkRead: "I checked this file myself",
    leftOutMarkReadFor: "I checked {name} myself",
    leftOutMarked: "Marked as checked by you.",
    leftOutUnmark: "Take back",
    leftOutUnmarkFor: "Take back the check on {name}",
    leftOutUnmarked:
      "The check is taken back. The file counts as not read again.",
    leftOutAdd: "Add a condition, requirement or criterion",
    leftOutAllChecked:
      "Every file the AI didn't read in full was checked by a person.",
    confirmUnreadOne:
      "1 file wasn't read in full and nobody has checked it. You can still confirm the reading.",
    confirmUnreadMany:
      "{count} files weren't read in full and nobody has checked them. You can still confirm the reading.",
    readByModel: "Read by a model ({model}). A person has to confirm it.",
    readByJob: "Read by a job. A person has to confirm it.",
    readByModelConfirmed: "Read by a model ({model}).",
    readByJobConfirmed: "Read by a job.",
    openCallPage: "Open the call's page",
    openPowerBdRecord: "Open the Power BD record",
    noDeadlineRead:
      "No deadline was read from this call. Add the date under Dates if the funder gives one.",
    deadlineComesWithReading:
      "The deadline appears here when the reading is done.",
    notKnownYet: "Not known yet",
    ownShareUnknown:
      "Our own share can't be worked out until the call's funding rate and largest grant are known.",
    ownShareFromBrief:
      "The funder pays {rate}% of the project's cost in the brief. We pay the other {own}%.",
    ownShareFromLargest:
      "For the largest grant: the funder pays {rate}% of the cost and we pay the other {own}%.",
    ownShareCapped: "The grant is held at the call's largest grant.",
    ownShareNothing: "Nothing",
    ownShareFullyFunded: "The funder pays the whole cost.",
    // Funding rates by company size (ADR 0031): maximum rates, so "up to".
    ownShareSizeUnknown:
      "The call's funding rate depends on company size, and the size of {company} isn't set. Set it on the Company screen to work out our own share.",
    ownShareNoCompanyBySize:
      "The call's funding rate depends on company size. Choose the company that applies, under step 2, to work out our own share.",
    ownShareNoRateForSize:
      "The call sets no funding rate for {size} companies, so our own share can't be worked out.",
    ownShareNeedsLargest:
      "Our own share can't be worked out until the call's largest grant is known, or the brief gives the project's cost.",
    ownShareFromBriefBySize:
      "As a {size} company, the funder pays up to {rate}% of the project's cost in the brief. We pay at least the other {own}%.",
    ownShareFromLargestBySize:
      "For the largest grant, as a {size} company: the funder pays up to {rate}% of the cost and we pay at least the other {own}%.",
    ownShareFullyFundedBySize:
      "As a {size} company, the funder may pay up to the whole cost.",
    ratesBySizeHeading: "Funding rate by company size",
    rateUpTo: "up to {rate}%",
    rateOurSize: "Our size",
    setCompanySize: "Set the company's size",
    /** A company size inside a sentence, such as "as a small company". */
    sizeInSentence: {
      MICRO: "micro",
      SMALL: "small",
      MEDIUM: "medium-sized",
      LARGE: "large",
    },
    noCurrencyNamed: "The call names no currency.",
    grantUpTo: "A grant is up to {max}.",
    grantRange: "A grant is between {min} and {max}.",
    noCurrency: "{amount} (currency not given)",
    noLowerLimit: "no lower limit",
    noUpperLimit: "no upper limit",
    fitYes: "A job thinks it fits",
    fitNo: "A job thinks it doesn't fit",
    fitOlder:
      "The job wrote this for an earlier version of the call. It may no longer hold.",
    summaryByAi: "Summary written by AI",
    summaryByAiCorrected: "Summary written by AI, corrected by a person",
    detailsByPerson: "A person corrected: {fields}",
    conflictsTitle: "The call's files disagree",
    conflictsBody:
      "The AI kept the value it found first. Compare the quotes, then correct the detail, or save it as it is. The notice goes once a person has set it.",
    conflictLine:
      "Files disagree on {detail}: we kept {value} from {source}; {others}.",
    conflictOther: "{source} says {value}",
    conflictSource: "{file}, p. {page}",
    conflictKept: "Kept",
    conflictRate: "{rate}%",
    conflictRateUpTo: "up to {rate}%",
    conflictPoints: "{points} points",
    conflictCorrect: "Correct {detail}",
    conflictDetails: {
      amountMin: "the smallest grant",
      amountMax: "the largest grant",
      fundingRate: "the funding rate",
      threshold: "the points needed to pass",
      fundingRatesBySize: "the funding rates by company size",
      "fundingRatesBySize.MICRO": "the funding rate for micro companies",
      "fundingRatesBySize.SMALL": "the funding rate for small companies",
      "fundingRatesBySize.MEDIUM":
        "the funding rate for medium-sized companies",
      "fundingRatesBySize.LARGE": "the funding rate for large companies",
    },
    conflictDialogNote:
      "The call's files disagree on {detail}. Save it as you see it here, changed or not, and it counts as set by you.",
    checkOutdatedTitle: "The call changed since the reading was confirmed",
    checkOutdated:
      "{by} confirmed an earlier version on {day}. Read what changed, then confirm again.",
    confirmNeedsApplication:
      "Choose who we apply as below. The confirmation is kept with that application.",
    confirmWaitsForReading:
      "A reading is running. Wait for it before you confirm.",
    confirmCallChanged:
      "The call changed while you were reading. Nothing was confirmed.",
    readingConfirmed: "Reading confirmed.",
    movedOnTitle: "The call changed while you were reading",
    movedOnBody:
      "Nothing was confirmed. This is what changed. Read it, then confirm again.",
    correctDetails: "Correct details",
    correct: "Correct",
    correctionNote:
      "A correction is kept when the call is read again. It makes a new version of the call, so the reading has to be confirmed again.",
    correctionSaved: "Correction saved.",
    correctedByPerson: "Corrected by a person",

    // Details form
    detailsTitle: "Correct the call's details",
    fieldTitle: "Title",
    fieldFunder: "Funder",
    fieldProgramme: "Programme",
    fieldLink: "Link",
    fieldSummary: "Summary",
    fieldStatus: "Status",
    fieldLanguages: "Languages",
    fieldLanguagesHint: "en, sl",
    fieldCurrencyHint: "Code, such as EUR",
    fieldRolling: "Rolling call: the funder set no closing date",
    fieldAmountMin: "Smallest grant",
    fieldAmountMax: "Largest grant",
    fieldCurrency: "Currency",
    fieldFundingRate: "Funding rate, in % of the cost",
    fieldThreshold: "Points needed in all",
    fieldRatesBySize: "Funding rate by company size, the most in % of the cost",
    fieldRatesBySizeNote:
      "Fill these in when the rate depends on company size, and leave the one funding rate empty. Leave a size empty when the call sets no rate for it.",
    fieldRatesQuote: "The funder's words for a new or changed rate",
    formRatesQuoteNeeded:
      "Choose the file and enter the funder's exact words for the rates by size, so each new or changed rate has its source.",
    formLinkNeeded: "Enter a full link that starts with http:// or https://.",
    formCurrencyNeeded: "Enter the currency as three letters, such as EUR.",
    formAmountNeeded: "Enter an amount as a number that is zero or more.",
    formRangeWrong: "The smallest grant can't be more than the largest.",
    formRateNeeded: "Enter the funding rate as a number from 0 to 100.",
    formNumberNeeded: "Enter a number that is zero or more.",
    formNumberAmbiguous:
      '"{typed}" could be read two ways. Write it without a thousands separator, such as 12500 or 12.5.',

    // Dates
    datesHeading: "Dates",
    addDate: "Add a date",
    addDateTitle: "Add a date",
    correctDateTitle: "Correct a date",
    correctDateOf: "Correct the date: {name}",
    dateOpens: "Opens",
    dateCutOff: "Deadline",
    dateResult: "Result",
    dateNote:
      "Enter the day and time as the funder gives them, in the funder's time zone.",
    dateGoneBadge: "No longer given",
    aimedDeadline: "We aim for this one",
    rollingNote: "Rolling call: the funder set no closing date.",
    noDates: "No dates were read from this call.",
    datesComeWithReading: "The dates appear here when the reading is done.",
    fieldDateKind: "What the date is",
    fieldDay: "Day",
    fieldTimeZone: "Funder's time zone",
    fieldTimeZoneHint: "Such as Europe/Vienna",
    fieldTimeKnown: "The call gives a time of day",
    fieldTime: "Time",
    fieldDateGone: "The call no longer gives this date",
    formDayNeeded: "Choose a day.",
    formZoneNeeded: "Enter a time zone such as Europe/Vienna.",
    formTimeNeeded: "Enter the time as hours and minutes.",

    // Files
    filesHeading: "Files",
    noFilesYet: "This call has no files yet.",
    noFiles: "No files",
    fileCopied: "Copied on {day}",
    fileNotCopied: "Not copied yet",
    filePage: "1 page with text",
    notReadYet: " · Not read yet",
    addGuide: "Add the rules",
    shortReading:
      "The reading found few or no items, so the rules are probably on another page. Add its link or paste its text before you decide.",
    filePages: "{pages} pages with text",
    readFile: "Read",
    readFileOf: "Read the file {name}",
    openLink: "Open link",
    filesNote:
      "Fetching copies the files from their links. Reading finds the dates, conditions and required items in them.",
    requestFetch: "Fetch the files",
    fetchRunning: "Fetching…",
    requestReading: "Read the call again",
    readingRunning: "Reading…",
    readingAsked: "A reading was asked for.",
    fetchAsked: "The files were asked for.",
    addFile: "Add a file",
    addPageText: "Add a PDF or the text",
    dropOnCall: "Drop to add these files to the call",
    addFileTitle: "Add a file of the call",
    addFileNote:
      "Give the link to the funder's text, upload it or paste it. Once it is in, it can be fetched and the call read from it.",
    addFileLink: "Link to the file",
    addFileUpload: "Or upload them",
    addFilePaste: "Or paste the text",
    addFilePasteNote:
      "For a page we can’t read: open it in your browser, select everything and paste it here.",
    addFilePasteName: "Pasted call text",
    pointsHeading: "What this funder wants",
    pointsNote:
      "Read by AI from the call. Open a line to see the funder’s own words.",
    pointKinds: {
      AIM: "What it wants to achieve",
      FUNDED: "What it pays for",
      NOT_FUNDED: "What it doesn’t pay for",
      HOW_DECIDED: "How it decides",
      TECHNOLOGY: "Technology it names",
      PAST_WINNER: "Who it has funded",
    },
    addFileAskReading: "Read the call once the file is in",
    addFileNeedOne: "Give a link, choose a file or paste the text.",
    addFileSteps: {
      UPLOAD: "Sending the file…",
      ADD_FILE: "Adding the file to the call…",
      ASK_READING: "Asking for a reading…",
    },
    addFileFailed: {
      UPLOAD: "The file was not sent.",
      ADD_FILE: "The file was not added to the call.",
      ASK_READING: "The file is in, but the reading was not asked for.",
    },
    addFileFailedLine: "{step} {problem}",
    fileAdded: "The file was added to the call.",
    downloadCopy: "Download",
    downloadCopyOf: "Download our copy of {name}",

    // Requests
    requestReadingRunning: "Reading the call",
    requestFetchRunning: "The call's files are being fetched",
    requestRefreshRunning: "The checks are running again",
    requestDraftRunning: "A draft is being written",
    requestReviewRunning: "A review is running",
    requestReadingLate: "The reading didn't finish",
    requestFetchLate: "The fetch didn't finish",
    requestRefreshLate: "The checks didn't finish",
    requestDraftLate: "The draft didn't finish.",
    requestReviewLate: "The review didn't finish.",
    requestAsked: "Asked for on {when}.",
    requestUsually: {
      MATCH:
        "A match check usually takes a few minutes. You can follow it on Now.",
      READING:
        "A reading takes a few minutes, longer for a call with many files. You can leave this page: Now says when it's done, or why it stopped.",
      FETCH: "Fetching usually takes under a minute.",
      REFRESH: "The checks usually take under a minute.",
      DRAFT:
        "A draft usually takes a few minutes. You can leave this page: Now says when questions are waiting.",
      REVIEW:
        "A review usually takes a few minutes. You can leave this page: Now says when the findings are in.",
    },
    requestSlow: {
      MATCH: "Checking the match is taking longer than usual",
      READING: "Reading the call is taking longer than usual",
      FETCH: "Fetching the files is taking longer than usual",
      REFRESH: "The checks are taking longer than usual",
      DRAFT: "The draft is taking longer than usual",
      REVIEW: "The review is taking longer than usual",
    },
    requestSlowBody:
      "Asked for {minutes} minutes ago. Long calls can take longer, but if nothing changes soon, ask again.",
    requestLateBody: "Asked for on {when}. It stopped without an answer.",
    requestBlocked: {
      MATCH: "The match check can't run right now",
      READING: "The call can't be read right now",
      FETCH: "The files can't be fetched right now",
      REFRESH: "The checks can't run right now",
      DRAFT: "The draft can't be written right now",
      REVIEW: "The review can't run right now",
    },
    requestByHandHint:
      "Meanwhile you can enter the call's title, dates and conditions by hand and confirm them.",
    readingBlockedTitle: "The call can't be read right now",
    enterByHand: "Enter details by hand",
    requestWaitsFor: "Still waiting for: {files}.",
    requestAgainElsewhere: "Ask again on the Application screen.",
    requestRefresh: "Run the checks again",
    refreshAsked: "The checks were asked to run again.",
    refreshNote:
      "The checks judge the conditions from the company's facts and bring the list of required items up to date.",

    // The page of a file
    seePage: "See the page",
    seePageOf: "See page {page}",
    pageTitle: "Page {page}",
    pageLoading: "Loading the page…",
    pageMissing: "There is no text for this page.",
    pageQuoteFound: "The quoted words are on this page.",
    pageQuoteNotFound:
      "The quoted words were not found on this page. Check the pages around it.",
    pagePrevious: "Previous",
    pageNext: "Next",
    pageOf: "Page {page}",
    pageOfPages: "Page {page} of {pages}",
    noQuote: "No words of the funder are stored for this.",
    powerBdNoteSource: "Our note from Power BD",
    powerBdNoteHint:
      "Written by our team in Power BD, not quoted from the funder. Check it against the call's own text.",

    // The AI rule
    aiHeading: "The rule on AI",
    aiFunderRule: "The funder's rule",
    aiOurRule: "Our rule for this application",
    aiOurRuleLabel: "Our rule",
    aiOurRuleNote:
      "Our rule decides what AI may do for this application. Only a funder's ban overrides it. Drafting and review need our rule to allow AI or ask for it to be disclosed.",
    aiNoApplication: "Choose who we apply as to set our own rule.",
    aiSetByPerson: "Set by a person",
    aiSetByReading: "Found by a reading of the call. A model read it.",
    aiSetByReadingWith:
      "Found by a reading of the call. A model read it ({model}).",
    aiSetByNobody: "Nobody has set it and no reading found one.",
    aiChangeFunderRule: "Change the funder's rule",
    aiCallRuleTitle: "The funder's rule on AI",
    aiCallRuleNote:
      "Set what the funder says. If a later reading finds that the funder bans AI, the ban wins over what is set here.",
    aiFunderBanTitle: "The funder bans AI. The ban wins.",
    aiFunderBanByReading:
      "A reading of the call found the ban. No rule set on the application opens it. If the reading is wrong, change the funder's rule and give the funder's words.",
    aiFunderBanByPerson:
      "A person set the ban on the call. No rule set on the application opens it.",
    aiOursLooserTitle: "Our rule allows more than the funder's",
    aiOursLooser:
      'The funder\'s rule is "{call}" and ours is "{ours}". Ours is what drafting and review follow, so make sure the application keeps to the funder\'s words, or set ours to match.',
    aiAdoptTitle: "Set our rule on AI",
    aiAdoptBody:
      "The funder's rule is \"{call}\". Ours is not set yet, so AI can't draft or review this application. Use the funder's rule, or set another under Rule details.",
    aiAdopt: "Use the funder's rule",
    aiOursHoldsTitle: "Our rule holds",
    aiOursHolds: "Our rule for this application counts: {rule}.",
    aiQuoteNeedsFile:
      "The call has no file yet, so the funder's words can't be kept with the rule. Add the call's file first to keep them.",
    aiSaveOurRule: "Save our rule",
    aiWhoMayChange:
      "Anyone can ban AI for this application. Only a person who may decide can allow it or ask for it to be disclosed.",
    aiBan: "Ban AI for this application",
    aiBanTitle: "Ban AI for this application?",
    aiBanBody:
      "Nothing will be drafted or reviewed with AI for this application. Only a person who may decide can allow it again.",
    aiRuleSaved: "The rule on AI was saved.",

    // Who we apply as
    applicantHeading: "Who we apply as",
    leadNameLabel: "Name of the lead",
    noCompanies:
      "This drive has no company yet. Add one on the Company screen first.",
    excludedTitle: "This company can't apply as things stand",
    excludedSameGroup:
      'We already apply to another call of the group "{group}". The funder lets a company apply to only one of them.',
    excludedPastAward:
      "Condition {number} rules out a company that won this before: {awards}.",
    excludedNoAward:
      "Condition {number} asks for an earlier award, and the company has none on record.",
    openOtherApplication: "Open that application",
    companyHasApplication:
      "This company already has an application for this call.",
    showThatApplication: "Show it",
    startConsidering: "Start considering this call",
    started: "The application was created.",
    saveApplicant: "Save company and role",
    applicantSaved: "Company and role saved.",
    applicantChangeNote:
      "Changing the company removes every judgement made so far. The checks then run again.",
    otherApplications: "{count} applications in this drive are for this call",
    onScreenNow: "On the screen now",
    show: "Show",

    // Conditions
    addCondition: "Add a condition",
    noConditions: "No conditions were read from this call.",
    tally:
      "{met} met · {notMet} not met · {open} still open · {declare} we would have to declare",
    judgeNeedsApplication: "Choose who we apply as to judge the conditions.",
    notJudged: "Not judged yet",
    notForOurRole: "Not for our role ({who})",
    conditionChanged:
      "The call changed this, so any judgement from before was removed.",
    conditionChangedUnmatched:
      "The call changed this after the version our application follows. The judgement shown may be out of date.",
    appliesEveryone: "Every applicant",
    appliesLead: "The lead only",
    appliesPartner: "Partners only",
    checkedRegister: "in a public register",
    checkedDeclaration: "by our own declaration",
    checkedDocument: "from a document we hand in",
    checkedFunderRecords: "in the funder's own records",
    checkedByLine: "The funder checks this {how}",
    groupLine: 'group "{group}"',
    testLine: "Code checks: {fact} {op} {values}",
    testLineYear: "Code checks: {fact} in {year} {op} {values}",
    testBetweenValues: "{low} and {high}",
    judgedByCode: "Judged by code",
    judgedByModel: "Judged by a model",
    judgedByPerson: "Judged by a person",
    proofHeading: "Our proof",
    callSays: "The funder's words",
    sourceNoWords: "No words were quoted from this source.",
    judge: "Judge",
    judgeAgain: "Judge again",
    correctItem: "Correct",
    nextQuestionHeading: "Next question",
    nextQuestionLeft: "{count} still open",
    judgeQuestion: "Does {company} meet this condition?",
    judgeTitle: "Condition {number}",
    judgeOutcome: "Your answer",
    judgeWhy: "Why",
    judgeWhyHint: "One or two sentences a colleague could check",
    judgeSource: "What the answer rests on",
    judgeSourceNeeded: '"Met" and "not met" need a source.',
    judgeSourceOptional: 'A source is not needed for "not known".',
    judgeSourceKind: "Kind of source",
    sourceEvidence: "An evidence file of the company",
    sourceWeb: "A web page",
    sourcePerson: "What a person knows",
    sourceNone: "No source",
    judgeEvidence: "Evidence file",
    judgeNoEvidenceFiles: "The company has no evidence files",
    judgeSourceWords: "The words it rests on",
    judgePersonNote: "Who knows this, and how",
    judgeSignedNote: "The judgement is recorded as yours, from your signature.",
    judgeSave: "Save judgement",
    judgementSaved: "Judgement saved.",
    judgeNoOutcome: "Choose an answer.",
    judgeNoReason: "Say why, in a sentence.",
    judgeNoSource: 'Give a source: "met" and "not met" need one.',
    judgeNoEvidence: "Choose an evidence file.",

    // Required items and criteria
    requirementsHeading: "What we have to hand in",
    addRequirement: "Add a required item",
    noRequirements: "No required items were read from this call.",
    criteriaHeading: "How the application is scored",
    addCriterion: "Add a criterion",
    noCriteria: "No scoring criteria were read from this call.",
    mandatory: "Must be handed in",
    optional: "Optional",
    limitLine: "At most {limit} {unit}",
    limitNoUnit: "Limit {limit}, unit not given",
    copiesLine: "{copies} needed",
    maxAgeLine: "No older than {days} days",
    thresholdLine: "An application needs {points} points in all.",
    pointsLine: "Up to {points} points",
    itemThresholdLine: "At least {points} points needed",
    itemGoneBadge: "No longer in the call",
    goneItemsHeading: "No longer in the call ({count})",
    goneItemsNote:
      "A later version of the call dropped these, or a person marked them so. The checks and counts leave them out. Restore one if the call still has it.",
    restoreItem: "Restore",
    restoreItemOf: "Restore {name} {number}",
    itemRestored: "The item is back in the call.",
    goneConfirmTitle: "Take this item out of the call?",
    goneConfirmBody:
      "{name} {number} moves to the items the call no longer has. The checks and counts stop using it. You can restore it from that list.",
    goneConfirm: "Take it out",
    goneKeep: "Keep it",
    unitCharacters: "characters",
    unitWords: "words",
    unitPages: "pages",

    // Item form
    addItemTitle: "Add what the reading missed",
    correctItemTitle: "Correct an item",
    itemCondition: "Condition",
    itemRequirement: "Required item",
    itemCriterion: "Criterion",
    itemNeedsFile:
      "The call has no file to quote from yet. An item needs the funder's words from one of the call's files.",
    fieldItemKind: "What it is",
    fieldItemNumber: "Number, as printed",
    fieldItemNumberHint: "4.2.5",
    fieldItemText: "What it asks",
    fieldItemName: "Name of the criterion",
    fieldQuote: "The funder's words",
    fieldQuoteOptional: "The funder's words, if the call has them",
    fieldQuoteFile: "File",
    fieldQuotePage: "Page",
    fieldQuoteWords: "Exact words",
    fieldAppliesTo: "Who it applies to",
    fieldCheckedBy: "How the funder checks it",
    fieldGroup: "Group of calls that exclude each other",
    fieldTest: "A test code can run",
    fieldTestNote: "Leave it empty when only a person can judge the condition.",
    fieldTestFact: "Company fact",
    noTest: "No test",
    fieldTestOp: "Must be",
    fieldTestValues: "Values",
    fieldTestValuesHint: "SI, AT or 10, 250",
    fieldTestYear: "Year, if the fact has one",
    fieldRequirementKind: "Kind",
    fieldFormFile: "Funder's form (optional)",
    fieldFormFileNote:
      "Choose the call file that is the funder's own form this item belongs in. A filled copy of that form is checked against the confirmed answers.",
    noFormFile: "Not part of a funder's form",
    formFileUnknown: "Unknown form file",
    formLine: "Funder's form: {form}",
    fieldLimit: "Limit",
    fieldLimitUnit: "Limit counted in",
    noLimitUnit: "Unit not given",
    fieldCopies: "How many are needed",
    fieldMaxAge: "Oldest allowed, in days",
    fieldFormats: "File formats",
    fieldFormatsHint: "PDF, DOCX",
    fieldMandatory: "It must be handed in",
    fieldMaxPoints: "Most points",
    fieldItemThreshold: "Points needed",
    fieldItemGone: "The call no longer has this item",
    factCountry: "Country",
    factRegion: "Region",
    factLegalForm: "Legal form",
    factRegisteredOn: "Day of registration",
    factMainActivity: "Main activity",
    factSize: "Size of the company",
    factEmployees: "Employees",
    factTurnover: "Turnover",
    factBalanceSheetTotal: "Balance sheet total",
    factShareCapital: "Share capital",
    factResearchStaff: "Research staff",
    factEarlierAward: "Earlier award",
    opOneOf: "one of",
    opNoneOf: "none of",
    opAtLeast: "at least",
    opAtMost: "at most",
    opBetween: "between",
    formItemNumberNeeded: "Enter the item's number as the call prints it.",
    dateQuoted: "The funder: “{words}”",
    dateLabelNoTime: "{day}, {noTime}",
    dateWhenTimed: "{funder} · {ours}",
    dateWhenDayOnly: "{day} ({zone}) · {noTime}",
    dateLabelWithTime: "{day}, {time} ({zone})",
    changeOnDay: "{day}: {what}",
    deleteCall: "Delete this call",
    deleteCallTitle: "Delete “{title}”?",
    deleteCallBody:
      "The call, its dates, files and conditions are deleted for everyone. This can't be brought back.",
    deleteCallConfirm: "Delete the call",
    deleteCallKeep: "Keep it",
    deleteRefusedOne:
      "An application to this call is still being considered or was turned down. Delete it first with “{button}”, so it doesn't lose its call.",
    deleteRefusedMany:
      "{count} applications to this call are still being considered or were turned down. Delete them first with “{button}”, one at a time, so none loses its call.",
    deleteKeptOne:
      "An application to this call has a history that matters, so the call stays with it. Only an application still being considered, or turned down, can be deleted.",
    deleteKeptMany:
      "{count} applications to this call have a history that matters, so the call stays with them. Only an application still being considered, or turned down, can be deleted.",
    callDeleted: "The call is deleted.",
    deleteApplication: "Delete the application",
    deleteApplicationTitle: "Delete the application for {company}?",
    deleteApplicationBody:
      "The application of {company} to this call is deleted for everyone, with its brief, items and judgements. The call stays. This can't be brought back.",
    applicationDeleted: "The application is deleted. The call stays.",
    historyHeading: "What changed in the call",
    historyEmpty: "Nothing has changed in the call since it was first read.",
    formNumberTaken:
      "Another {name} already has the number {number}. Give this one its own number.",
    formNumberTakenGone:
      "A {name} the call no longer has still carries the number {number}. Restore that one instead, or give this one its own number.",
    formItemTextNeeded: "Enter what the item asks.",
    formQuoteNeeded: "Choose the file and enter the funder's exact words.",
    formPageNeeded: "Enter the page as a whole number, 1 or more.",
    formTestValuesNeeded:
      'Enter the test\'s values, with commas between them. "Between" needs two.',

    // What changed in a call
    changeAdded: "Added",
    changeChanged: "Changed",
    changeGone: "Gone",
    changeBefore: "Before",
    changeAfter: "Now",
    changedNumber: "its number",
    changedWording: "its wording",
    changedQuote: "the funder's words it rests on",
    changedAppliesTo: "who it applies to",
    changedTest: "its test",
    changedCheckedBy: "how the funder checks it",
    changedGroup: "its group",
    changedKind: "its kind",
    changedMandatory: "whether it must be handed in",
    changedForm: "the form it belongs in",
    changedLimit: "its limit",
    changedCopies: "how many are needed",
    changedMaxAge: "how old it may be",
    changedFormats: "its file formats",
    changedPoints: "its points",
    changedThreshold: "the points needed",
    changeDateAdded: "A new date: {name}, {when}.",
    changeDateGone: "The call no longer gives the date: {name}, {when}.",
    changeDateMoved: "{name} moved from {before} to {after}.",
    changeItemAdded: 'New: {name} {number}, "{text}".',
    changeItemGone: '{name} {number} was dropped: "{text}".',
    changeItemChanged: '{name} {number} changed ({fields}): "{text}".',
    changeItemNewOrChanged: '{name} {number} is new or changed: "{text}".',
    changeAiRule:
      'The funder\'s rule on AI changed from "{before}" to "{after}".',
    changeAiRuleQuote: "The funder's words on AI changed.",

    // History
    earlierHeading: "What we did the last times",
    earlierEmpty: "We have no earlier application to this programme.",
    earlierFunded: "Funded",
    earlierRejected: "Not funded",
    earlierMissed: "Deadline missed",
    earlierWithdrawn: "Withdrawn",
    earlierSubmitted: "Submitted, no result yet",
    earlierGo: "Decided go",
    earlierNoGo: "Decided no-go",
    earlierUndecided: "Not decided yet",
    earlierReason: "Reason: {reason}",
    earlierNoReason: "No reason was recorded.",
    openEarlier: "Open",
    awardSource: "Source",
    awardSourcePage: "Source, page {page}",

    // Decide-by date
    decideByHeading: "Decide by",
    decideByLabel: "Decide by",
    decideByChosen: "chosen by a person",
    decideByDefault: "set by the usual rule from the deadline",
    decideByAsk:
      "This call gives no deadline, so there is no usual day to decide by. Choose one.",
    decideByNone: "No day is set yet. Choose one.",
    aimForDeadline: "Deadline we aim for",
    saveDecideBy: "Save the day",
    decideBySaved: "The decide-by day was saved.",

    // The decision
    decidedGo: "Decided: go",
    decidedNoGo: "Decided: no-go",
    decidedBy: "{name}, {when}",
    decisionReasonHint:
      "Why go, or why not. It is shown the next time this programme comes round.",
    deciding: "Deciding…",
    goDone: "Decided: go. The application is now being prepared.",
    noGoDone: "Decided: no-go.",
    goButNoRefresh:
      "Decided: go. But the checks were not asked to run again: {reason}",
    goNeedsCheck: "Before a go, a person must confirm our reading of the call.",
    goWarnExcluded:
      'As things stand this company can\'t apply. See why under "Who we apply as".',
    goWarnNotMet: "{count} conditions are judged not met.",
    goWarnNotMetOne: "1 condition is judged not met.",
    goNoteOpen: "{count} conditions are still open.",
    goNoteOpenOne: "1 condition is still open.",
    goRefusedTitle:
      "The go was refused: the call changed since the reading was checked",
    goRefusedVersions:
      "The reading was checked at version {checked}. The call is now at version {current}.",
    goRefusedRecorded: "The call's own history since the check:",
    goRefusedNothingNamed:
      "No changed item is marked. A date, a detail or the rule on AI may have changed. Read the call again from the top.",
    goRefusedNext: "Read what changed, confirm the reading again, then decide.",
    behindTitle: "The call has a newer version",
    behindBody:
      "This application uses version {ours}. The call is at version {theirs}. Updating removes the judgements of changed conditions and empties the reading check.",
    needReason: "Enter a reason to enable the decision buttons.",
    confirmNoGo: "Stop preparing this application?",
    closePreparation:
      "No-go closes this application and stops preparation. A decider can choose Go later and resume work.",
    syncNow: "Update to the latest call",
    synced: "The application now uses the latest call.",
    openApplication: "Open the application",

    // Missed
    missedTitle: "The deadline was missed",
    missedBody: "The deadline was {when}.",
    missedBodyNoDate: "The deadline passed without a go.",
    missedWhyHeading: "Why it was missed",
    missedWhyLabel: "What happened",
    saveMissedWhy: "Save the reason",
    missedWhySaved: "The reason was saved.",
    reopenHeading: "Reopen with a later deadline",
    reopenDeadline: "Later deadline",
    reopen: "Reopen",
    reopened: "The application is being considered again.",
    reopenNoLater:
      "The call gives no later deadline. If the funder published one, add it under Dates.",
    reopenNote: 'Reopening puts the application back to "considering".',
  },
  application: {
    title: "Application",
    sections: {
      label: "Application sections",
      brief: "Brief",
      rows: "Items",
      checks: "Checks",
      package: "Package",
      after: "After submission",
      missed: "Missed deadline",
      confirmed: "{confirmed} of {total} confirmed",
      blocking: "{count} blocking",
      current: "{count} current",
      writeBack: {
        TO_APPROVE: "To approve",
        WAITING: "Sending",
        FAILED: "Failed",
        NOT_SENT: "Not sent",
        SENT: "Sent",
      },
    },
    aiDetails: "AI rule and usage",
    nextAction: {
      decide: "Go to decision",
      brief: "Go to brief",
      item: "Go to item",
      checks: "Go to checks",
      package: "Go to package",
      request: "Go to requests",
      result: "Go to result",
      missed: "Go to missed deadline",
    },
    selectApplication: "Select application",
    stagesHeading: "Stages",
    briefHeading: "Project brief",
    briefProblem: "Problem",
    briefWork: "Work",
    briefResult: "Result",
    briefMonths: "Length",
    briefCost: "Total cost",
    briefOwnShare: "Own share",
    rowsHeading: "Items we must send",
    rowsTable: {
      item: "Item",
      state: "State",
      writtenBy: "Written by",
      files: "Files",
      findings: "Findings",
      fileOne: "1 file",
      filesMany: "{count} files",
      open: "{count} open",
      blocking: "{count} blocking",
      toQuestion: "Open the question",
    },
    questionHeading: "One question at a time",
    questionFor: "For {name}",
    answerPlaceholder: "Write what only our team knows…",
    saveAnswer: "Save answer",
    confirmRow: "Confirm item",
    draftWithAi: "Draft with AI",
    editItem: "Edit",
    saveEdit: "Save edit",
    findingsHeading: "Funder-style check findings",
    runCheck: "Run check",
    markFixed: "Mark fixed",
    dismissFinding: "Dismiss with reason",
    dismissReasonLabel: "Why can this stay as written?",
    dismissedReason: "Dismissal reason",
    packageHeading: "Package and submission",
    buildPackage: "Build package",
    packageBlockedNote:
      "Fix every blocking finding and run the checks again, and confirm all required items, before building the package.",
    packageReadyNote:
      "All blocking findings are cleared. Package can be built now.",
    recordSubmission: "Record submission",
    recordHandedToLead: "Record handed to the lead",
    recordFunderRequest: "Record funder request",
    recordResult: "Record result",
    funderRequestPrompt: "What did the funder ask for?",
    funderRequestDeadline: "Response deadline",
    resultOutcomeLabel: "Funder decision",
    resultFunded: "Funded",
    resultNotFunded: "Not funded",
    resultAmountLabel: "Awarded amount (EUR)",
    partnerLeadNote: "Consortium lead",
    loading: "Loading the application…",
    notInDrive: "This application isn't in this drive.",
    notListed:
      "You are not on this application's people list, so you can read it but not change it. A person who may decide adds people in Settings.",
    saved: "Saved.",
    notSet: "not set",
    openCall: "Open the call",
    goThere: "View request",
    stageDue: "due {day}",
    amountInvalid: "Enter an amount, such as 12500 or 12 500,50.",
    dayInvalid: "Enter a full date.",
    dayTimeInvalid: "Enter a date and a time.",
    zoneInvalid:
      "Enter a time zone such as Europe/Brussels, and a time such as 17:00.",
    useLaptop: "Use a laptop for this.",
    useLaptopWrite: "Write and edit on a laptop.",
    useLaptopPackage: "Build packages on a laptop.",
    useLaptopSubmit: "Record the submission on a laptop.",
    callLoading: "Loading the call…",
    callNone: "This application has no call.",
    callProblem: "The call didn't load",
    callMissing:
      "We couldn't load the call. The items show without the funder's text, and the checks can't run.",
    callFile: "Call document",
    showPage: "Show the page",
    hidePage: "Hide the page",
    pageNotThere: "That page isn't stored.",
    callChangedTitle: "The call changed",
    callChanged:
      "We used version {ours} of the call. The call is now at version {theirs}. Items may have changed.",
    callChangedItems:
      "We used version {ours} of the call. Version {theirs} changed these items. Update to the latest call to refresh rows and judgements.",
    callItemChange: {
      NEW: "Item {number} is new: {text}",
      CHANGED: "Item {number} changed, so our answer may need redoing: {text}",
      GONE: "Item {number} was dropped, so our answer is no longer needed: {text}",
    },
    callConditionChange: {
      NEW: "Condition {number} is new or changed: {text}",
      CHANGED:
        "Condition {number} changed, so our judgement of it is removed: {text}",
      GONE: "Condition {number} was dropped, so our judgement of it is removed: {text}",
    },
    callMatchAgain: "Update to the latest call",
    refreshWorking: "Updating to the latest call…",
    refreshDidNotFinish: "The update to the latest call didn't finish.",
    deadlinePassed: "The deadline has passed.",
    partnerNote: "We prepare our share and hand it to {lead}, who submits.",
    partnerLeadUnknown: "the lead",
    noGoTitle: "No-go",
    decisionBy: "{reason} · {by}, {at}",
    missedTitle: "The deadline was missed",
    missedNoReason: "No reason is recorded yet.",
    withdrawnTitle: "Withdrawn",
    withdrawnOn: "Closed {day}.",
    aiHeading: "AI rule",
    aiFunderWords: "The funder's words on AI",
    aiWhoMayChange:
      "Only a person who may decide changes this rule, on the Call screen: {names}. Anyone can apply a ban.",
    aiWhoMayAllow:
      "A person who may decide sets the rule on the Call screen: {names}.",
    banNotCopiedTitle: "The funder bans AI",
    banNotCopiedBody:
      "The call bans AI, but this application doesn't hold the ban yet. Nothing is drafted or reviewed meanwhile.",
    banNotCopiedRemoves:
      "The call bans AI, but this application doesn't hold the ban yet. Applying it removes everything a model wrote here and reopens those items.",
    banApply: "Apply the ban here",
    banConfirmTitle: "Apply the funder's ban here?",
    banConfirmBody:
      "Applying the ban removes what a model wrote here, and it can't be brought back:",
    banRemovesStatements: "Statements a model wrote, edited ones too: {count}",
    banRemovesQuestions: "Questions a model asked: {count}",
    banRemovesJudgements: "Judgements of conditions a model made: {count}",
    banRemovesFindings: "Findings of the review by a second model: {count}",
    banConfirmAfter:
      "The items that held them open again. What people wrote stays.",
    callChangedAfterSubmit:
      "We sent the application for version {ours} of the call, and the call is now at version {theirs}. What was sent stays as it was: a submitted application keeps its original version. Open the call to read what changed.",
    deleteApplication: "Delete this application",
    deleteTitle: "Delete this application?",
    deleteBody:
      "“{title}” is deleted for everyone, with its brief, items and judgements. It can't be brought back.",
    deleteNote:
      "Only an application that is still being considered, or was turned down, can be deleted: anything later has a history that matters. The drive deletes it, so the application keeps no record of it.",
    deleteWhyStage:
      "Only an application that is still being considered, or was turned down, can be deleted.",
    deleting: "Deleting…",
    aiUsesHeading: "Uses of AI on this application",
    aiUsesCount: "Uses of AI on this application: {count}",
    aiUsesNone: "No AI model has been used on this application.",
    aiUsesNote:
      "Every use of a model is logged here. A package for a funder who asks for disclosure lists them.",
    aiUseWhen: "When",
    aiUseWhat: "What for",
    aiUseModel: "Model",
    aiUseItem: "Item",
    aiUseWholeApplication: "The whole application",
    next: {
      heading: "Next",
      decide: "Decide whether to apply. The go or no-go is on the Call screen.",
      writeBrief: "Write the project brief.",
      confirmBrief: "Read the brief and confirm it.",
      answerQuestion: "Answer the open question.",
      writeRow: "An item has nothing in it yet.",
      confirmRow: "An item waits to be confirmed.",
      fixBlocker: "A blocking finding stops the package.",
      buildPackage: "The items are settled. Build the package to submit.",
      recordSubmission:
        "The package is ready. Send it, then record the submission.",
      answerRequest:
        "Build the package that answers the funder, send it, then mark the request as answered.",
      proposedResult:
        "A result was found on a winners list. Check whether it is ours.",
      waitForResult:
        "Nothing to do until the funder writes. Record a request or the result when it comes.",
      keepFiles: "Set how long the grant contract says files must be kept.",
      explainMissed:
        "Say why the deadline was missed. If the call has a later deadline, the application can be reopened with it.",
    },
    why: {
      rowNotInRequest:
        "The funder's open request doesn't name this item, so it can't change now.",
      funderItemWaits:
        "The funder asked for this item, but no request names it yet. Under After the submission, correct the open request and choose this item, or record a new request, then it can be written.",
      notPartner: "Only a partner adds items the lead asked for.",
      noBrief: "Write the brief first.",
      briefNotConfirmed: "Confirm the brief first. Drafting starts from it.",
      aiRule: "The AI rule doesn't allow this.",
      noSubmitPackage: "Build a package to submit first.",
      requestRecorded:
        "The funder has sent a request, so the submission stays as recorded.",
      notFunded: "Files are kept longer only after a funded result.",
      deciderOnly: "Only a person who may decide can do this: {names}.",
      nobody: "nobody is listed",
      signIn: "Sign in to do this.",
      notListed:
        "Only a person on this application's people list can do this. A person who may decide adds people in Settings.",
    },
    whyStage: {
      editBrief: "The brief can change only while considering or preparing.",
      editBudget: "The budget can change only while preparing.",
      addLeadItem: "Items from the lead can be added only while preparing.",
      addFunderItem:
        "Items from the funder can be added only after submission.",
      requestDraft:
        "A draft can be asked for only while preparing or answering the funder.",
      markSubmitted:
        "A submission can be recorded only while preparing, or after a missed deadline.",
      undoSubmission:
        "Only a submitted application has a submission to take back.",
      withdraw:
        "Only an application that is being prepared or was submitted can be withdrawn.",
      recordRequest: "The funder asks for more only after submission.",
      recordResult:
        "A result can be recorded only for a submitted application.",
      undoResult: "Only a decided application has a result to take back.",
      row: "This item can't change in this stage.",
    },
    briefName: "Project name",
    briefMonthsLabel: "Length in months",
    briefMonthsValue: "{months} months",
    briefCostLabel: "Total cost",
    briefEmpty:
      "No brief yet. Say in a few lines what the project is, so drafting has something to start from.",
    briefWrite: "Write brief",
    briefEdit: "Change brief",
    briefConfirm: "Confirm brief",
    briefConfirmNote:
      "Drafting starts from the brief, so a person confirms it first.",
    briefUnconfirmed: "Brief not confirmed",
    briefEditUnconfirms: "A changed brief must be confirmed again.",
    briefCopied: "Started from the brief of an earlier application.",
    briefCopiedFrom:
      "Started from the brief “{name}” of an earlier application.",
    briefCopyFrom: "Start from an earlier brief",
    briefCopyNone: "Don't copy",
    briefIncomplete: "Fill in the name, the problem, the work and the result.",
    briefMonthsInvalid: "Enter the length in whole months.",
    lessonsEarlier: "What earlier results taught us",
    lessonsEarlierFunder: "What earlier results from {funder} taught us",
    itemNumber: "Item {number}",
    itemUnnumbered: "Item",
    itemFromLead: "Asked by the lead",
    itemFromFunder: "Asked by the funder",
    itemUnknown: "The call's text for this item isn't available.",
    units: {
      CHARACTERS: "characters",
      WORDS: "words",
      PAGES: "pages",
    },
    rowsCount: "{confirmed} confirmed, {remaining} to go",
    rowsNone: "No items yet. They appear after updating to the latest call.",
    rowsNonePartner: "No items yet. Add what the lead asks of us.",
    rowMandatory: "Must be sent",
    rowOptional: "Optional",
    rowGone: "The call no longer asks for this.",
    rowChanged:
      "The call changed this. Check our item against the funder's words, then confirm it.",
    rowChangedUnmatched:
      "The call changed this after the version our items follow. Update to the latest call.",
    rowLimit: "at most {limit} {unit}",
    rowCopies: "{copies} copies",
    rowMaxAge: "not older than {days} days",
    rowFormats: "as {formats}",
    rowForm: "Funder's form: {form}",
    rowFormUnknown: "Unknown form file",
    rowDue: "due {day}",
    rowFunderWords: "The funder's words",
    rowLessons: "Lessons for this kind of item: {count}",
    rowLength: "{characters} characters, {words} words.",
    rowOverLimit: "Over the limit of {limit} {unit}.",
    rowEmpty: "Nothing here yet.",
    rowAnsweredNoDraft:
      "The question is answered. Ask for a draft again, or write the answer.",
    rowAnsweredDraftWaits:
      "The question is answered. A new draft is asked for once no question is left. Or write the answer now.",
    rowWrite: "Write",
    rowSkip: "Not needed",
    rowReopen: "Reopen",
    rowOwner: "Who looks after it",
    rowOwnerNobody: "Nobody yet",
    unsaved: "Unsaved changes",
    newerRow:
      "This item changed. Review the latest saved version below before replacing it.",
    orphanStatement:
      "A statement in your draft was removed or its author changed. To preserve authorship, remove that statement from your draft or cancel and use the saved version.",
    replaceRow: "Replace saved version",
    useSaved: "Use saved version",
    savedEmpty: "No saved answer.",
    evidenceExpired: "expired {day}",
    rowEditUnconfirms: "A changed item must be confirmed again.",
    writeInOne:
      "This call takes applications in {language} only. Write the answer in {language}.",
    writeInMany:
      "This call takes applications in {languages} only. Write the answer in one of them.",
    languageOr: " or ",
    answerLabel: "Your answer",
    questionWaits:
      "This item has a question. It shows when the one before it is answered.",
    questionsWaiting: "More questions wait: {count}. They show one at a time.",
    questionAsked: "The draft asked",
    questionAnswered: "We answered",
    statementLabel: "Statement {number}",
    statementAdd: "Add a statement",
    statementRemove: "Remove statement",
    statementEdited: "edited by a person",
    statementSource: "Source:",
    statementOpenLink: "Open link",
    statementStaysMarked:
      "AI wrote this. It stays marked as AI's after you change it.",
    evidenceAttach: "Evidence for this item",
    evidenceNone: "The company has no evidence yet.",
    evidenceGone: "A file that is no longer in this drive",
    evidenceUntitled: "Untitled file",
    evidencePersonal: "Personal",
    evidenceExpires: "valid until {day}",
    evidenceUploadNote: "Upload new files on the Company screen.",
    draftAsk: "Draft the open items with AI",
    draftWorking: "A draft is being written. This can take a few minutes.",
    draftAfterAnswers:
      "Every question is answered, so a new draft was asked for.",
    draftAfterAnswersRefused:
      "Your answer is saved, but a new draft couldn't be asked for: {why}",
    draftDidNotFinish: "The draft didn't finish.",
    draftNotOffered: "No drafting with AI: the rule is “{rule}”.",
    extraAddLead: "Add an item the lead asked for",
    extraAddFunder: "Add an item the funder asked for",
    extraChange: "Change item",
    extraChangeNote: "Changing an item reopens its row.",
    extraLeadNote:
      "For something the lead asks of us that the call doesn't list.",
    extraFunderNote:
      "For something the funder asks for after submission that the call doesn't list.",
    extraText: "What is asked for",
    extraKind: "Kind",
    extraDue: "Due on",
    extraLimit: "Length limit",
    extraLimitUnit: "Counted in",
    extraMandatory: "We must send this",
    extraTextRequired: "Say what is asked for.",
    extraLimitInvalid: "Enter the limit as a whole number.",
    extraRemove: "Remove item",
    extraRemoveTitle: "Remove this item?",
    extraRemoveBody:
      "The item and its row are removed, with what was written in it.",
    budgetHeading: "Budget",
    budgetPartnerNote: "As a partner, this is our share of the budget only.",
    budgetNoCall:
      "The call isn't loaded, so its limits and funding rate are not checked yet.",
    budgetEmpty: "No budget lines yet.",
    budgetAddLine: "Add line",
    budgetChangeLine: "Change line",
    budgetEditLine: "Change line {line}",
    budgetRemoveLine: "Remove line {line}",
    budgetRemoveTitle: "Remove budget line",
    budgetRemoveBody: "Remove the line {line} of {amount}?",
    budgetCategory: "Category",
    budgetCategoryPlaceholder: "Staff, equipment, travel…",
    budgetCategoryRequired: "Give the line a category.",
    budgetDescription: "Description",
    budgetAmount: "Amount",
    budgetEligible: "Eligible",
    budgetEligibleYes: "Yes",
    budgetEligibleNo: "No",
    budgetEligibleLabel: "The funder counts this cost as eligible",
    budgetActions: "Actions",
    budgetTotal: "Total cost",
    budgetEligibleTotal: "Eligible costs",
    budgetMaxRequest: "Most we can request",
    budgetRate: "({rate}% of eligible costs)",
    budgetNoRate: "The call gives no funding rate",
    budgetRateUpTo: "(up to {rate}% of eligible costs, for a {size} company)",
    budgetRateSizeUnknown:
      "The call's rate depends on company size. Set the company's size on the Company screen.",
    budgetNoRateForSize: "The call sets no funding rate for {size} companies",
    budgetLimits: "The call's limits",
    budgetNoLimits: "The call gives none",
    budgetMin: "at least {amount}",
    budgetMax: "at most {amount}",
    budgetOwnShare: "Own share",
    budgetRequested: "Amount we request",
    budgetSaveRequested: "Save amount",
    checksNever: "The checks have not run yet.",
    checksStale:
      "An item or the budget changed since the checks ran. Run them again.",
    checksRanAt: "Last run: {at}.",
    checksCounts: "Open findings: {open}. Blocking: {blocking}.",
    checksLive:
      "Right now the checks would find {count} faults, {blocking} of them blocking. Run the check to store them.",
    checksRunning: "Checking…",
    checksRan: "The checks ran. Findings: {count}. Blocking: {blocking}.",
    checksNoCall: "The checks need the call, and it isn't loaded.",
    formNotFetched:
      "The file {file} could not be fetched, so the form was not checked.",
    formTotal: "the total cost",
    formRequested: "the amount requested",
    findingsBudget: "About the budget",
    findingsGeneral: "About the whole application",
    findingsByRowNote: "A finding about one item shows on that item.",
    findingBlockerNote:
      "This stops the package to submit. It closes when the fault is fixed and the checks run again.",
    findingFromCall: {
      REQUIREMENT:
        "If the call is wrong about item {number}, correct the item there and the checks run again.",
      AI_RULE:
        "If the funder's rule on AI is wrong, correct it on the call and the checks run again.",
      DETAILS:
        "If the call's amounts or funding rate are wrong, correct its details there and the checks run again.",
    },
    findingOpenOnCall: {
      REQUIREMENT: "Open item {number} on the call",
      AI_RULE: "Open the funder's rule on AI",
      DETAILS: "Open the call's details",
    },
    findingDismissedBecause: "Dismissed because:",
    reviewHeading: "Review by a second model",
    reviewNote:
      "A second model reads the package as the funder would: how each award criterion stands, and what to fix. It gives no score.",
    reviewByCriterion: "What the funder decides by",
    reviewNotJudged: "The review gave no sound answer on this one.",
    findingFix: "To fix it:",
    reviewAsk: "Ask for a review",
    reviewAskAgain: "Ask for a new review",
    reviewWorking: "The review is running. This can take a few minutes.",
    reviewDidNotFinish: "The review didn't finish.",
    reviewNotOffered: "No review by AI: the rule is “{rule}”.",
    reviewNeedsPackage:
      "Build a package first. The reviewer reads the newest package that is not outdated.",
    reviewNotShown: "The reviewer was not shown these files",
    packagePersonalNote:
      "A package never holds a personal file such as a CV. It lists them, and they are added on your device when you download.",
    packageNoStorage:
      "File storage isn't available here, so a package can't be built or downloaded.",
    packagePurpose: {
      REVIEW: "Package to review",
      SUBMIT: "Package to submit",
      ANSWER: "Package to answer the funder",
    },
    packageAbout: {
      REVIEW:
        "For a colleague or the reviewing model to read. Holds every item with content, confirmed or not.",
      SUBMIT:
        "What we send. Holds the confirmed items, their evidence and the budget. The checks run as part of building it.",
      ANSWER: "Holds the confirmed items that the funder's open request names.",
    },
    pre: {
      met: "Done:",
      notMet: "Not yet:",
      stageSubmit:
        "The application is being prepared, or its deadline was missed",
      stageAnswer: "The funder has an open request",
      callLoaded: "The call is loaded, so the checks can run",
      callMissing: "The call isn't loaded, so the checks can't run",
      noBlockers: "No blocking finding",
      blockers: "Blocking findings: {count}",
      rowsSubmit: "Every item we must send is confirmed or not needed",
      rowsSubmitWaiting: "Items we must send, not confirmed: {count}",
      rowsAnswer: "Every item of the open request is confirmed or not needed",
      rowsAnswerWaiting: "Items of the open request, not confirmed: {count}",
    },
    packageBuilding: "Building…",
    packageBuilt:
      "Built {file}. Personal files listed, not included: {personal}.",
    packageNotBuilt:
      "The package was not built. Blocking findings: {blocking}. Items not settled: {waiting}. The findings are stored, so you can see what to fix.",
    packageFileNotFetched:
      "The file “{file}” could not be fetched, so the package was not built.",
    packagesBuilt: "Packages built",
    packagesNone: "No package yet.",
    packageBuiltAt: "Built {at} · {file}",
    packageCallVersion: "· call version {version}.",
    packagePersonalListed: "Personal files listed: {count}.",
    packageSent: "Submitted",
    packageAnswered: "Sent as an answer",
    packageOutdated: "Outdated",
    packageCurrent: "Current",
    packageDownload: "Download",
    packageDownloading: "Downloading…",
    packageDownloaded:
      "Downloaded. Personal files added on this device: {personal}.",
    packagePersonalGone:
      "Downloaded, but personal files that are no longer there were left out: {count}.",
    packageNotFetched: "The package could not be fetched.",
    packageFile: {
      heading: "{purpose} · {title}",
      built: "Built {builtAt} · call version {version}",
      extraItem: "Extra item",
      notConfirmed: "not confirmed",
      answer: "{file} ({characters} characters, {words} words)",
      limit: "Limit: {limit} {unit}.",
      personal: "Personal files listed, not included: {count}",
      missing: "Evidence without a file: {count}",
      budget: "total {total}, requested {requested}",
      disclosureHeading: "Use of AI in this application",
      disclosureNone: "No statement in this package was written by AI.",
      disclosureRow:
        "{item}: {written} of {total} statements written by AI, {edited} of them edited by a person.",
      disclosureUses: "Each use of an AI model:",
      disclosureUse: "{at} · {purpose} · {model}",
    },
    aiPurposes: {
      JUDGE: "Judging the conditions",
      DRAFT: "Drafting answers",
      REVIEW: "Reviewing the package",
    },
    submissionHeading: "Submission",
    submissionNote:
      "Not submitted yet. The app sends nothing: send the package yourself, then record it here.",
    submittedOn: "Submitted on {at} by {by}",
    submissionReference: "Reference: {reference}",
    submissionNoReference: "No reference recorded.",
    recordSubmissionNote:
      "Record when the application was sent, and with which package. Only a person who may decide does this.",
    submissionPackage: "Package that was sent",
    submissionOutdatedWarning:
      "Something changed after this package was built. Choose it only if this is what was really sent.",
    submissionDay: "Sent on",
    submissionTime: "Time ({zone})",
    submissionReferenceLabel: "The funder's reference (if any)",
    submissionTakeBack: "Take the submission back",
    submissionTakeBackBody:
      "Use this only when the submission was recorded by mistake. The application is being prepared again.",
    takeBackBanNote:
      "AI is banned here. Taking the submission back removes what a model wrote.",
    handOverHeading: "Handing over to the lead",
    handOverNote:
      "Not handed to the lead yet. The app sends nothing: hand the package over yourself, then record it here.",
    handedOverOn: "Handed to the lead on {at} by {by}",
    recordHandOverNote:
      "Record when our share went to the lead, and with which package. Only a person who may decide does this.",
    withdraw: "Withdraw",
    withdrawTitle: "Withdraw this application?",
    withdrawBody: "Withdrawing closes this application for good.",
    afterHeading: "After the submission",
    requestsHeading: "Requests from the funder",
    requestsNone: "The funder has not asked for anything.",
    requestOpenTitle: "The funder asked for more",
    requestOpen: "Open",
    requestReceived: "Received {day}",
    requestAnsweredOn: "Answered {at}",
    requestAnsweredWith: "Answered with the package {file}, built {at}.",
    requestLetter: "Letter: {file}",
    requestCorrect: "Correct request",
    requestRemove: "Remove request",
    requestRemoveTitle: "Remove this request?",
    requestRemoveBody:
      "Remove a request only when it was recorded by mistake. Its items can no longer change.",
    requestMarkAnswered: "Mark as answered",
    requestNeedsPackage: "Build a package to answer the funder first.",
    requestRowsWaiting: "Items of this request not confirmed yet: {count}.",
    requestBanWarning:
      "AI is banned here. Recording the request removes what a model wrote in the items it names.",
    requestReceivedDay: "Received on",
    requestZone: "The funder's time zone",
    requestDueTime: "Time (if given)",
    requestDueTimeNote:
      "Without a time, the answer is due until that day ends where the funder is.",
    requestRows: "Which items answer it",
    requestRowsNote:
      "Only these items can change while the request is open. If the funder asks for something new, add it as an item first.",
    requestTextRequired: "Say what the funder asked for.",
    requestRowsRequired: "Choose at least one item.",
    requestDueBeforeReceived: "A request can't be due before it was received.",
    requestAnsweredNote:
      "Record when the answer went to the funder, and with which package.",
    requestAnswerPackage: "Package that was sent",
    requestAnsweredDay: "Answered on",
    letterLabel: "The funder's letter",
    letterNone: "No letter",
    resultHeading: "Result",
    resultNone: "No result yet.",
    proposedTitle: "A result was found on a winners list",
    proposedUnconfirmed: "Not confirmed",
    proposedBody: "The list names {company}, amount {amount}. Found {at}.",
    proposedNote:
      "Nothing is recorded until a person who may decide records the result.",
    proposedReject: "Not ours",
    proposedRejectTitle: "Mark this result as not ours?",
    proposedRejectBody:
      "This can't be taken back. No result will be proposed again for this application, so a person who may decide records the result when the funder sends it.",
    proposedAccept: "It is ours: record the result",
    proposedRejected:
      "A result found on a winners list was marked as not ours.",
    resultDialogNote:
      "Only a person who may decide records the result. The application closes on the day of the decision.",
    resultReasonLabel: "Why the funder said no",
    resultReasonChoose: "Choose a reason",
    resultReasons: {
      INCOMPLETE: "The application was incomplete",
      NOT_ELIGIBLE: "We were not eligible",
      BELOW_THRESHOLD: "Below the points threshold",
      OUT_OF_MONEY: "The money ran out",
      OTHER: "Another reason",
    },
    resultDecidedDay: "Decided on",
    resultAmount: "Amount awarded",
    resultAmountIn: "Amount awarded ({currency})",
    resultTotal: "Total points",
    resultPointsHeading: "Points by criterion",
    resultCriterion: "Criterion",
    resultPoints: "Points",
    resultPointsOf: "Points (of {max})",
    resultComment: "Comment",
    criterionUnknown: "A criterion that is no longer in the call",
    resultOutcomeRequired: "Choose funded or not funded.",
    resultReasonRequired: "Say why the funder rejected the application.",
    resultTotalInvalid: "Enter the total points as a number.",
    resultPointsInvalid: "Enter points as a number.",
    resultRecorded: "Decided {day}. Recorded by {by}.",
    resultTakeBack: "Take the result back",
    resultTakeBackBody:
      "Use this only when the result was recorded by mistake. The application is open with the funder again.",
    keepFilesHeading: "Keeping the files",
    keepFilesLabel: "Keep files until",
    keepFilesNotSet: "Set the date the grant contract gives.",
    keepFilesSet: "Files are kept until {day}.",
    lessonsHeading: "Lessons",
    lessonsNote: "A lesson shows on the next application to this funder.",
    lessonsNone: "No lessons yet.",
    lessonAdd: "Add a lesson",
    lessonEdit: "Change lesson",
    lessonRemove: "Remove lesson",
    lessonText: "What we learned",
    lessonTextRequired: "Write the lesson.",
    lessonAbout: "What it is about",
    lessonAboutAll: "The whole application",
    lessonAboutItem: "Item: {item}",
    lessonAboutCriterion: "Criterion: {criterion}",
    writeBack: {
      heading: "Give back to the vault",
      intro:
        "What we learned goes to the knowledge vault as one source, and the vault turns it into notes. Nothing is sent until a person approves it. The next application that asks for similar things can then cite it, with how this one fared.",
      never:
        "Never sent: the files themselves, the budget, answers that rest on personal or confidential files, and anything kept from models.",
      headerLabel: "Always sent first",
      headerNote:
        "These lines name the call, the funder, the company and the outcome, so every note made from it says how the application fared.",
      partsLabel: "Parts to send",
      partsCount: "Parts to send: {count} of {total}.",
      partsNote:
        "Every part is ticked to go. Open a part to read exactly what the vault gets; untick it to leave it out.",
      partLabel: "{kind}: {subject}",
      includePart: "Send {part}",
      table: {
        send: "Send",
        part: "Part",
        madeBy: "Made by",
      },
      include: "Send this part",
      leftOut: "Left out",
      leftOutNote: "This part won't be sent.",
      kinds: {
        BRIEF: "Brief",
        ROW: "Answer",
        DECISION: "Funder's decision",
        LESSON: "Lesson",
      },
      withheld: "Not shown, because these can't be sent:",
      withheldWhy: {
        BUDGET: "a budget item",
        KEPT_TEXT: "one that quotes text kept from models",
        PRIVATE_SOURCE: "one that rests on a private or kept file",
        UNKNOWN_ITEM: "one for an item the call no longer names",
      },
      blocked: {
        KEPT_DOCUMENT:
          "This application is kept from models, so nothing of it goes to the vault.",
        KEPT_TEXT:
          "The call's title or the company's name quotes text kept from models, so nothing of this application goes to the vault.",
      },
      nothingToSend: "There is nothing to send yet.",
      nothingChosen: "Keep at least one part, or don't give anything back.",
      loading: "The call is still loading.",
      approve: "Approve and send",
      approveAgain: "Approve again and send",
      approving: "Approving…",
      approvedNote:
        "Approving sends exactly the parts above. Once the vault has it, it can't change.",
      waiting: "Waiting to be sent",
      waitingBody:
        "Approved by {who} on {when}. The vault usually takes it within a minute.",
      slow: "Sending is taking longer than usual",
      notFinished: "Sending didn't finish",
      notFinishedBody:
        "Approved by {who} on {when}, but it wasn't sent. Approve it again to send it.",
      failed: "Not sent",
      failedBody: "On {when}: {problem}",
      notSent: "Not sent yet",
      notSentBody:
        "Approved by {who} on {when}, but nothing sent it. Approve it again to send it.",
      sent: "Sent to the vault on {day} by {who}",
      sentBody:
        "The vault keeps it as a source and makes notes of it. It can't change any more.",
      sentWhat: "What was sent",
      approvedWhat: "What will be sent",
      someone: "a person no longer listed",
    },
  },
  company: {
    title: "Company",
    selectCompany: "Select company",
    createCompany: "Add company",
    createCompanyTitle: "Add a company",
    createCompanyNote:
      "Creates a folder in this drive with a company document and its name fact.",
    companyNameLabel: "Company name",
    companyNamePlaceholder: "e.g. Linden Grid Systems Lda",
    companyNameRequired: "Enter a company name.",
    noCompaniesTitle: "No companies yet",
    noCompaniesBody:
      "Add a company to keep its facts, past awards, signers and evidence files together in one folder.",
    factsHeading: "Company facts",
    awardsHeading: "Past awards",
    signersHeading: "Signers",
    evidenceHeading: "Evidence files",
    uploadFile: "Upload file",
    addFact: "Add fact",
    addFactTitle: "Add company fact",
    confirmFact: "Confirm fact",
    correctFact: "Correct",
    removeFact: "Remove",
    removeFactTitle: "Remove company fact",
    removeFactBody: "Remove this fact from the company record?",
    factKeyLabel: "Fact",
    factCustomLabel: "Label",
    factCustomLabelPlaceholder: "e.g. ISO 9001 certificate number",
    factYearLabel: "Year (optional)",
    factYearPlaceholder: "e.g. 2025",
    factInvalidYear: "Year must be a four-digit year.",
    factValueRequired: "Enter a value.",
    factHintParticipantCode: "Must be nine digits.",
    factHintCountry: "Must be two capital letters, such as SI or PT.",
    factHintRegisteredOn: "Must be a day as YYYY-MM-DD.",
    factHintSize: "Choose MICRO, SMALL, MEDIUM or LARGE.",
    factHintNumber: "Must be a number, zero or more.",
    factHintAmount: "Must be an amount, zero or more.",
    factHintCodePage:
      "Must be a GitHub address, such as https://github.com/acme. Each match check reads the public repositories behind it.",
    untitledCompany: "Untitled company",
    addedLabel: "Added",
    factQuoteLabel: "Note or exact words (optional)",
    factQuotePlaceholder: "Where this value came from",
    confirmedFactEditNote:
      "This fact is confirmed. Saving a different value or source replaces it with a new fact that waits for a person to confirm it. Saving it unchanged changes nothing.",
    noFacts: "No facts recorded yet.",
    yearLabel: "Year",
    sourceLabel: "Source",
    addAward: "Add award",
    addAwardTitle: "Add past award",
    editAwardTitle: "Edit past award",
    removeAwardTitle: "Remove past award",
    removeAwardBody: "Remove this past award from the company record?",
    awardProgrammeLabel: "Programme",
    awardProgrammePlaceholder: "e.g. Regional Innovation Fund",
    awardProjectLabel: "Project",
    awardProjectPlaceholder: "e.g. Microgrid Sensor Pilot",
    awardDateLabel: "Awarded on",
    awardAmountLabel: "Amount (optional)",
    awardCurrencyLabel: "Currency (optional)",
    awardCurrencyPlaceholder: "Code, such as EUR",
    awardRequired: "Enter a programme, project and award date.",
    awardInvalidAmount: "Enter a non-negative number for the amount.",
    noAwards: "No past awards recorded yet.",
    addSigner: "Add signer",
    addSignerTitle: "Add signer",
    editSignerTitle: "Edit signer",
    removeSignerTitle: "Remove signer",
    removeSignerBody: "Remove this signer from the company?",
    signerNameLabel: "Signer name",
    signerNamePlaceholder: "e.g. Tomasz Kowalski",
    signerRoleLabel: "Role (optional)",
    signerRolePlaceholder: "e.g. Managing Director",
    signerNameRequired: "Enter the signer's name.",
    noSigners: "No signers recorded yet.",
    noEvidence: "No evidence files uploaded yet.",
    issuedLabel: "Issued",
    expiresLabel: "Expires",
    noExpiry: "No expiry",
    expired: "Expired",
    expiringSoon: "Expiring soon",
    validFile: "Valid",
    unlabelledKind: "Kind not set",
    confidential: "Confidential",
    notConfidential: "Not confidential",
    personalData: "Personal file",
    uploadDialogTitle: "Upload evidence file",
    chooseFileLabel: "File to upload",
    fileNameLabel: "File name",
    fileTitleLabel: "Title (optional)",
    fileTitlePlaceholder: "e.g. Tax clearance certificate 2027",
    issuerLabel: "Issuer (optional)",
    issuerPlaceholder: "e.g. Tax Authority",
    signedByLabel: "Signed by (optional)",
    signedByPlaceholder: "e.g. Tomasz Kowalski",
    evidenceKindLabel: "Evidence kind",
    issueDateLabel: "Issue date (optional)",
    expiryDateLabel: "Expiry date (optional)",
    confidentialityLabel: "Confidentiality",
    confidentialOption: "Confidential — no AI model may read this file",
    notConfidentialOption: "Not confidential",
    personalCheckLabel:
      "Personal file (about a person, such as a CV or an employment form)",
    alwaysPrivateNote:
      "A CV or an employment form is always confidential and personal.",
    personalConfidentialNote:
      "A personal file is always confidential. Its drive document gets a neutral name (such as Personal file 1), while its real name stays inside the document.",
    notConfidentialConfirmTitle: "Confirm this file is not confidential",
    notConfidentialConfirmBody:
      "You selected Not confidential. AI models may read non-confidential files when a call allows AI. Are you sure this file is not confidential?",
    notConfidentialAccept: "Yes, mark as not confidential",
    notConfidentialKeep: "Keep confidential",
    uploadingStageHashing: "Checking file…",
    uploadingStageReserving: "Preparing upload…",
    uploadingStageUploading: "Uploading file…",
    uploadingStageSaving: "Saving evidence document…",
    attachmentsUnavailable:
      "Files can't be uploaded here yet. Ask whoever looks after your workspace.",
    chooseFileRequired: "Choose a file to upload.",
    chooseKind: "Choose what this file is",
    chooseKindRequired: "Say what kind of file this is.",
    dateOrderError: "Expiry date cannot be earlier than the issue date.",
    privacyHeading: "Kind and privacy",
    privacyHelp:
      "These labels decide who may read the file and when a personal file is deleted.",
    detailsHeading: "File details",
    alwaysPrivateKindLocked:
      "A CV or an employment form keeps its kind. Upload the file again under the right kind.",
    notConfidentialWarning:
      "AI models may read this file when the call allows AI.",
    editEvidenceTitle: "Edit evidence",
    editEvidenceAction: "Edit evidence",
    downloadFile: "Download",
    issuerPrefix: "Issuer",
    signedByPrefix: "Signed by",
    fileRefMissing: "No file attached yet.",
    filesCountOne: "1 file",
    filesCountMany: "files",
    correctFactTitle: "Correct company fact",
    factValueLabel: "Value",
    factSourceLabel: "Source document or record",
    profile: {
      heading: "What the company does",
      kinds: { BUILDS: "Builds", DONE: "Has done", PLANS: "Plans" },
      read: "Read from the vault",
      readAgain: "Read the vault again",
      write: "Write it yourself",
      edit: "Correct",
      empty:
        "Suggestions can't tell yet which calls suit this company. Have its products, finished work and plans read from the vault, then confirm them.",
      noVault:
        "Suggestions can't tell yet which calls suit this company. Write what it builds and plans, or name a vault in Settings to have it read there.",
      looking: "Reading the vault. Asked {when}.",
      didNotFinish: "The reading asked for {when} didn't finish. Try again.",
      nothingFound:
        "The vault was read on {when} and said nothing about what this company does. Check that the company's name is the one the vault uses.",
      nothingNew: "The vault was read on {when}. Nothing has changed.",
      nothingToRead:
        "The vault had nothing AI may read about this company on {when}.",
      stopped: "The reading on {when} stopped: {why}",
      confirmed:
        "Confirmed by {who}, {when}. Suggestions look for calls that suit it.",
      proposalFirst: "This is what the vault says. Is it right?",
      proposalChange: "The vault has changed. Is this still right?",
      proposalNote:
        "Change any words, or untick a line to leave it out. Suggestions use it once you confirm.",
      onlyDecider:
        "A person who may decide confirms it before suggestions use it.",
      editNote: "Suggestions use the lines you keep.",
      keep: "Keep",
      before: "Before: {text}",
      why: "Where this comes from",
      lineLabel: "{kind}, one line",
      addLineTo: "Add a line to “{kind}”",
      addLine: "Add a line",
      confirm: "Confirm what it does",
      notNow: "Not now",
      leaveOut: "Leave this note out",
      leaveOutNamed: "Leave out the note {note}",
      letIn: "Read it again",
      leftOutOne: "1 note is left out",
      leftOutMany: "{n} notes are left out",
      unnamedNote: "A vault note",
      ownWords: "Written by a person",
    },
    findFacts: "Find missing facts",
    findFactsNote:
      "A job looks in the evidence and the vault notes that AI may read. What it finds shows as unconfirmed, with the page and the words it rests on.",
    findFactsLooking: "Looking for facts. Asked {when}.",
    findFactsDidNotFinish:
      "The search asked for {when} didn't finish. Try again.",
    missingFactsLabel: "Not recorded yet",
    noMissingFacts: "Every usual fact has a value.",
    unconfirmedFactsOne: "1 fact waits for a person to confirm it.",
    unconfirmedFactsMany: "{n} facts wait for a person to confirm them.",
    foundByAiNote:
      "AI found this value. Check it against its source before you confirm it.",
    sourceDocumentUnknown: "Document {id}",
    seePage: "See the page",
    pageDialogTitle: "{title}, page {page}",
    pageLoading: "Loading the page…",
    pageMissing:
      "This page has no stored text. Ask for the file to be read again, then look once more.",
    pageCount: "Page {page} of {pages}",
    previousPage: "Previous page",
    nextPage: "Next page",
    quotedWords: "Quoted words",
    quoteOnPage: "The quoted words are on this page.",
    quoteNotOnPage:
      "The quoted words are not on this page. Find them before you confirm the fact.",
    pageTextLabel: "Text of the page",
    readingNotAsked: "Not read yet",
    readingNow: "Reading",
    readingDidNotFinish: "Reading didn't finish. Try again.",
    readingReadOne: "Read, 1 page",
    readingReadMany: "Read, {n} pages",
    readingNoText: "Read, but no page has text",
    readingProblem: "Couldn't be read",
    readFile: "Read file",
    readFileAgain: "Read again",
    readingAskedToast: "Asked for the file to be read.",
    proposedDetailsBadge: "Details proposed by AI · unconfirmed",
    proposedDetailsNote:
      "AI read these from the file: {fields}. They stay unconfirmed until a person confirms or corrects them.",
    confirmDetails: "Confirm details",
    detailTitle: "title",
    detailIssuer: "issuer",
    detailIssuedOn: "issue date",
    detailValidUntil: "expiry date",
    detailSignedBy: "signed by",
    usedByOpenApplication: "An open application uses this file.",
    deletionByJobNote:
      "The Clean up job deletes personal files that are due, once a day. A file deleted here goes at once.",
    deleteDueOn: "Due for deletion on {day}.",
    deleteDueNow:
      "Due for deletion since {day}. The Clean up job deletes it on its next run.",
    deleteWhyNeverUsed:
      "No application used it, so it goes 12 months after it was added.",
    deleteWhyLastClosed:
      "That is 12 months after the last application that used it closed.",
    deleteWhyContract: "The grant contract requires keeping it until then.",
    deleteKeptWhileOpen:
      "Kept while the application {application} is open. Its 12 months start when that application closes.",
    deleteAskContract:
      "The application {application} was funded. Say until when the grant contract requires its files to be kept. This file is kept until you do.",
    contractDateLabel: "Keep files until",
    saveContractDate: "Save date",
    contractDateRequired: "Choose a day.",
    untitledApplication: "Untitled application",
    sameFileTitle: "This file is already kept",
    sameFileBody:
      "The same file is already kept as evidence here: {titles}. Uploading it again makes a second evidence document for the same file.",
    sameFileUploadAnyway: "Upload it again anyway",
    personalFileName: "Personal file {n}",
    nothingChanged: "Nothing changed, so nothing was saved.",
    aPerson: "a person",
    factLabelRequired: "Say what this fact is in the label.",
    dayInvalid: "Enter a whole day, such as 2027-03-31.",
    sourceKindLabel: "Where it comes from",
    sourceKindPerson: "A person's word",
    sourceKindWeb: "A web page",
    sourceKindEvidence: "A page of an evidence file",
    sourceAsIs: "As found: {kind}",
    sourceAsIsNote:
      "The source stays as it was found. Choose another kind to give a new one.",
    sourceUrlLabel: "Link to the page",
    sourceUrlPlaceholder: "https://",
    sourceFileLabel: "Evidence file",
    sourceChooseFile: "Choose a file",
    sourceOtherCompanyFile: "{title} (another company)",
    sourcePageLabel: "Page (optional)",
    sourceWordsLabel: "Exact words (optional)",
    sourceWordsPlaceholder: "Copy the words that state it",
    sourceUrlRequired:
      "Enter the full link to the page, starting with https://.",
    sourceFileRequired: "Choose the evidence file it comes from.",
    sourcePageInvalid: "A page is a whole number from 1.",
    sourceNoFiles:
      "No evidence file is kept yet. Upload the file first, then cite its page.",
    sourceDocumentGone: "a file no longer in this drive",
    factsOutcomeFoundOne:
      "The search on {when} found 1 fact. It waits below for a person to confirm it.",
    factsOutcomeFoundMany:
      "The search on {when} found {n} facts. They wait below for a person to confirm them.",
    factsOutcomeNothingFound:
      "The search on {when} found none of the missing facts in what it may read.",
    factsOutcomeNothingToRead:
      "The search on {when} had nothing it may read. Every file starts confidential, and a file is read only once it has text. Mark a file not confidential, or choose a vault in Settings, to let it be read.",
    factsOutcomeNothingMissing:
      "The search on {when} found every usual fact already recorded.",
    factsOutcomeStopped: "The search on {when} stopped: {why}",
    factsStopReasons: {
      AI_RULE: "the AI rule doesn't allow it.",
      NOT_READABLE: "something it needed may not be read by AI.",
      KEPT_TEXT: "the material holds a text kept from models.",
      SPENDING_LIMIT: "this month's AI spending limit is reached.",
      SAME_MODEL: "no other AI model was free to do it.",
      BAD_ANSWER: "the AI model's answer couldn't be used.",
      MODEL_REFUSED:
        "the AI service refused the key, the credit or the model name. An admin checks the Grants connection.",
      MODEL_FAILED: "the AI service didn't answer. Try again in a few minutes.",
    },
    factsStopUnknown: "it ended early.",
    looseEvidenceHeading: "Files not tied to a company",
    looseEvidenceNote:
      "These evidence files are in no company's folder, so no company counts them. Delete a file that isn't needed, or move it into a company's folder in the drive.",
    noFolderUpload:
      "This company's document is not in a folder of its own, so a file uploaded for it would belong to no company. Move the company document into its own folder in the drive, then upload.",
    deleteEvidenceAction: "Delete file",
    deleteEvidenceTitle: "Delete this file?",
    deleteEvidenceBody:
      "{title} is deleted for everyone in this drive. It can't be brought back.",
    deleteEvidenceUsed:
      "These applications use it, and would point at a file that is gone: {applications}.",
    deletePersonalNote:
      "A personal file stays stored until an admin has it erased. Deleting lists it in Settings for an admin to erase.",
    deletePersonalNotListed:
      "The file was deleted, but it could not be listed for erasure. Tell an admin to erase it: {name}.",
    erasureWhyPerson: "A person deleted it on the Company screen.",
    deleteForGood: "Delete for good",
    deletedToast: "Deleted.",
    deleteCompanyAction: "Delete company",
    deleteCompanyTitle: "Delete this company?",
    deleteCompanyBody:
      "{name} is deleted for everyone in this drive, with its facts, signers and past awards. It can't be brought back. Its folder stays in the drive, empty.",
    deleteCompanyUsed:
      "Applications apply as this company, so it can't be deleted: {applications}.",
    deleteCompanyHasFiles:
      "Delete its evidence files first. {n} still belong to it.",
    companyNameTaken:
      "Another company already goes by this name. Give this one a name people can tell apart.",
    unmarkPersonalTitle: "Stop treating this as a personal file?",
    unmarkPersonalBody:
      "A personal file is deleted when its keeping period ends. Un-ticking Personal cancels that: the file stays until someone deletes it. It stays confidential until you mark it otherwise.",
    unmarkPersonalAccept: "Yes, it is not personal",
    unmarkPersonalKeep: "Keep it personal",
    overviewLabel: "Where this company stands",
    overviewConfirmed: "Facts confirmed",
    overviewConfirmedValue: "{n} of {total}",
    overviewToConfirm: "Facts to confirm",
    overviewMissing: "Facts not recorded",
    overviewFiles: "Files to check",
    overviewFilesHint:
      "Expired, expiring soon, or holding details AI proposed.",
    sectionsLabel: "Sections of the company record",
    toConfirmHeading: "Waiting for a person to confirm",
    toConfirmNote:
      "Check each value against its source, then confirm it or correct it.",
    factGroups: {
      IDENTITY: "Identity and registration",
      PLACE: "Where it is",
      SIZE: "Activity and size",
      MONEY: "Finances",
      OTHER: "Other facts",
    },
    correctFactNamed: "Correct {fact}",
    removeFactNamed: "Remove {fact}",
    editNamed: "Edit {name}",
    removeNamed: "Remove {name}",
    editEvidenceNamed: "Edit evidence: {title}",
    downloadNamed: "Download {title}",
    deleteEvidenceNamed: "Delete file: {title}",
    deleteCompanyZoneHeading: "Delete this company",
    deleteCompanyZoneNote:
      "Deletes the company for everyone, with its facts, signers and past awards. Its evidence files must go first, and no application may apply as it.",
    fileProblems: {
      empty: "The file is empty.",
      oldDoc: "An old .doc file. Upload a DOCX or PDF copy as well.",
      oldXls: "An old .xls file. Upload an XLSX or PDF copy as well.",
      oldOffice: "An old Office file. Upload a DOCX, XLSX or PDF copy as well.",
      unknownKind:
        "This kind of file isn't read. Upload a PDF, DOCX or XLSX copy as well.",
      pdfDamaged: "This PDF is damaged and couldn't be opened.",
      pdfLocked:
        "This PDF is locked with a password. Upload a copy without the password.",
      pdfScan:
        "This PDF is a scan without text. A person must enter its items by hand.",
      zipDamaged: "This file is damaged and couldn't be opened.",
      zipTooBig: "This file is too big to read.",
      zipNoReadableFiles:
        "This ZIP has no file we can read. Put PDF, Word, Excel, web page or text files in it.",
      zipTooManyFiles:
        "This ZIP has too many files. Split it into smaller ZIP files.",
      notOffice: "This zip file is neither a Word file nor an Excel file.",
      docxNoText:
        "This Word file has no text. If it holds scans, a person must enter its items by hand.",
      xlsxNoValues: "This Excel file has no values in its sheets.",
      htmlNoText:
        "This web page has no text to read. It may only show its text in a browser.",
      needsBrowser:
        "This page shows its text only in a browser. Add the page as a PDF, or paste its text.",
      textNoText: "The file has no text.",
      failed: "The file couldn't be read.",
    },
  },
  checks: {
    sentences: {
      "ai.banned-text":
        "{item} holds text written by AI, and this funder bans AI.",
      "row.missing": "{item} is required and isn't confirmed.",
      "evidence.missing": "{item} points at a file that is gone.",
      "evidence.expired":
        "{file} expires on {expires}, before the deadline on {deadline}.",
      "evidence.no-issue-date":
        "{file} has no issue date, so its age can't be checked against the {days} days allowed.",
      "evidence.too-old":
        "{file} was issued on {issued}, more than {days} days before the deadline.",
      "evidence.unsigned": "{file} isn't signed.",
      "evidence.wrong-signer":
        "{file} is signed by {signer}, who isn't listed as a signer of the company.",
      "evidence.wrong-format": "{file} must be one of: {formats}.",
      "row.over-limit": "{item} is {used} {unit} long. The limit is {limit}.",
      "row.too-few-copies": "{item} needs {copies} files and has {count}.",
      "row.same-supplier":
        "{item} needs {copies} files from {copies} different issuers.",
      "ai.banned-judgement":
        "A condition was judged by AI, and this funder bans AI.",
      "budget.no-request": "The budget has lines but no amount requested.",
      "budget.over-eligible":
        "The request of {requested} is more than the eligible costs of {eligible}.",
      "budget.over-rate":
        "The request of {requested} is over {rate}% of the eligible costs, which is {max}.",
      "budget.over-max":
        "The request of {requested} is over the call's maximum of {max}.",
      "budget.below-min":
        "The request of {requested} is under the call's minimum of {min}.",
      "budget.similar-award":
        '{programme} already funded "{project}". Check that this budget asks for different work.',
    },
    item: "Item {number}",
    thisItem: "This item",
    aFile: "A file",
    aPersonalFile: "A personal file",
    units: { CHARACTERS: "characters", WORDS: "words", PAGES: "pages" },
  },
  settings: {
    title: "Settings",
    sectionLabel: "Settings section",
    peopleSection: "People & access",
    sourcesSection: "Sources",
    aiSection: "AI spending & suggestions",
    privacySection: "Privacy & erasures",
    checkSources: "Check sources",
    personAction: "{action} · {name}",
    documentName: "Grant Settings",
    accessHeading: "Access",
    accessNote:
      "Who may open and change this drive. View can read it, Edit can change records, and Manage can also change this list.",
    accessLoading: "Reading who has access…",
    accessAdminOnly:
      "Only an admin of this drive can see and change who has access.",
    accessUnavailable: "We couldn't load who has access to this drive.",
    accessEmpty:
      "Only admins can open this drive. Add a wallet address to let someone else in.",
    accessAdd: "Add access",
    accessAddTitle: "Add access to this drive",
    accessAddressLabel: "Wallet address",
    accessAddressPlaceholder: "0x…",
    accessLevelLabel: "What they may do",
    accessLevelHint:
      "Edit is needed to work on grants. View is for reading only; Manage also lets them change this list.",
    accessLevelFor: "Access for {who}",
    accessOwnLocked:
      "Your own access can't be changed here, so you can't lock yourself out. Another admin can change it.",
    accessLastAdminLocked:
      "The only admin keeps Manage, so someone can still change this list. Give another person Manage first.",
    accessAdded: "Added {day} by {by}",
    accessSaved: "Access saved.",
    accessRemoved: "Access removed.",
    accessRemove: "Remove",
    accessRemoveTitle: "Remove access",
    accessRemoveBody:
      "Remove access for {who}? They will no longer be able to open this drive.",
    powerBdHeading: "Power BD leads",
    powerBdNote:
      "Move funding opportunities from Power BD into this drive. Each lead moves once, keeps a link to its Power BD record, and Power BD is not changed.",
    powerBdLoading: "Looking for Power BD opportunities…",
    powerBdEmpty:
      "No Power BD funding opportunities to import yet. Add one in Power BD, or check that you have read access to it.",
    powerBdReadOnly:
      "You can see these leads, but you need edit access to this drive to import one.",
    powerBdImportSelected: "Import selected",
    powerBdImportSelectedCount: "Import selected ({count})",
    powerBdSelectLead: "Select {title}",
    powerBdSelectAll: "Select all",
    powerBdClearSelection: "Clear selection",
    powerBdImporting: "Importing…",
    powerBdImportedBadge: "Imported",
    powerBdAllImported: "All Power BD funding leads are already in this drive.",
    powerBdImportedToastOne: "Imported {title} into Calls.",
    powerBdImportedToastMany: "Imported {count} leads into Calls.",
    powerBdImportErrorTitle: "The lead was not imported",
    powerBdNoFunder: "Funder and programme not set in Power BD",
    powerBdUntitled: "Untitled funding opportunity",
    powerBdOpenCall: "Open the call",
    powerBdOpenCallOf: "Open the call made from {title}",
    powerBdRetryNote:
      "Importing again goes on with the call already made for it, so no second call is created.",
    powerBdDialogTitle: "Leads in Power BD",
    peopleHeading: "People and who may decide",
    peopleNote:
      "Only a decider can change the people list, choose the vault, allow kept items again, confirm an erasure, turn suggestions on or change the monthly AI limit.",
    serverIdentityTitle: "Automatic tasks use {name}'s address",
    serverIdentityNote:
      "A job could then act as {name}. Ask whoever looks after your workspace to give the automatic tasks an address of their own, or take that address off the people list.",
    mayDecide: "May decide",
    preparesOnly: "Prepares only",
    addPerson: "Add person",
    addPersonTitle: "Add person",
    editPersonTitle: "Change person",
    removePersonTitle: "Remove person",
    removePersonConfirm: "Remove this person from the people list?",
    lastDeciderNote:
      "At least one person must have an address and be allowed to decide.",
    personNameLabel: "Name",
    personAddressLabel: "Ethereum address",
    personEmailLabel: "Email (optional)",
    personMayDecideLabel: "May decide",
    noAddress: "No address",
    vaultDriveHeading: "Knowledge vault",
    vaultDriveNote:
      "The vault holding the team's shared notes. The chat reads it with each person's own access, and the jobs read it to find facts and draft. Only what someone keeps from models stays out.",
    vaultFieldLabel: "Vault",
    vaultDrivePlaceholder: "Choose a vault",
    vaultDriveSearching: "Looking for vaults…",
    vaultDriveSearchingHelp:
      "Looking for the knowledge vaults of this workspace.",
    vaultDriveNoVault: "No vault found",
    vaultDriveEarlier: "The vault chosen earlier (not found here)",
    vaultUnnamed: "Unnamed vault",
    vaultDriveHelp:
      "Find facts, drafts and refreshes look up notes in this vault. The knowledge vaults of this workspace are listed here.",
    vaultDriveNoVaultHelp:
      "There is no knowledge vault in this workspace yet. Create one, then choose it here.",
    vaultReassure:
      "Choosing a vault changes nothing in it. Everything else works without one, and a decider can change it here at any time.",
    clearVaultDrive: "Clear",
    keptFromAiHeading: "Kept from AI models",
    keptFromAiNote:
      "A document or a text that AI must not read, even in the vault. Any listed person can add one; only a decider can allow it again.",
    keptEmpty: "Nothing is kept from models yet.",
    keptAddButton: "Keep from models",
    keptDialogTitle: "Keep from AI models",
    keptTextLabel: "Text to keep from models (optional)",
    keptTextPlaceholder: "Exact text to keep from AI models",
    keptNeedOne: "Give a document id, a text, or both.",
    keptAllowAgain: "Allow again",
    keptAllowConfirmTitle: "Allow item to AI models again",
    keptAllowConfirmBody:
      "Only a decider can allow a kept item again. AI models can then read it, unless it is a file whose labels keep it private.",
    keptAddedBy: "Added by",
    keptDocumentPrefix: "Document",
    suggestionsHeading: "Suggestions",
    suggestionsNote:
      "When on, jobs may suggest calls that fit a company. At most five suggestions wait at once. They are on trial: they haven't yet passed the test against past applications, so check each one before you rely on it.",
    suggestionsOn: "Suggestions on",
    suggestionsOff: "Suggestions off",
    suggestionsToggleLabel: "Turn call suggestions on",
    sourcesHeading: "Sources we watch",
    sourcesNote:
      "Every source reports when it last worked. Failed or empty checks never show as no new calls.",
    aiSpendHeading: "AI spending limit",
    aiSpendNote:
      "AI stops for the rest of the month once spending reaches the limit. The limit starts at €100.",
    aiLeft: "{left} left this month",
    aiLimitReachedTitle: "The limit is reached. AI has stopped until {day}.",
    aiLimitReachedBody:
      "It starts again then, or as soon as a decider raises the limit. Until then:",
    aiStopsSuggestions:
      "No call is read for suggestions. A reading that was stopped is tried again next month.",
    aiStopsDrafting: "Nothing is drafted, and no fact or file is read by AI.",
    aiStopsReview: "No package is reviewed.",
    aiGoesOn:
      "Coded checks, deadlines, reminders and your own writing go on as before.",
    monthlyLimitLabel: "Monthly limit (EUR)",
    spentThisMonth: "Spent this month",
    saveLimit: "Update limit",
    aiLimitReachedBadge: "Limit reached",
    aiSpendWithinBadge: "Within limit",
    erasureHeading: "Files awaiting erasure",
    erasureHelp:
      "These files were deleted. Ask an admin to erase each document by its ID. Confirm only after the admin has verified erasure.",
    erasureDone: "Confirm erasure",
    aiLimitInvalid: "Enter a number of euros, zero or more.",
    peopleSyncNote:
      "Every application keeps its own copy of this list, closed ones too. A change here is sent to each of them.",
    removePersonSteps:
      "Every application takes the new list first. Only then is the person removed here.",
    peopleSending: "Sending the new list to the applications…",
    peopleRefusedTitle: "Some applications did not take the new list",
    peopleRefusedBefore:
      "The settings were not changed, because some applications refused the new list. The applications that took it already have the new list, so for now they and the settings disagree.",
    peopleRefusedAfter:
      "The settings were changed. The applications that refused still have the old list.",
    peopleTookList: "Already have the new list:",
    peopleRefusedList: "Refused the new list:",
    peopleRefusedBeforeNext:
      "Try again once a person who may decide on each refused application is signed in: the settings change only when every application has the new list. To call the change off instead, change the person back here.",
    peopleRefusedAfterNext:
      "Try again once a person who may decide on each refused application is signed in.",
    peopleRefusedWhy:
      "Only a person who may decide on an application can change its list.",
    addSource: "Add source",
    addSourceTitle: "Add a source",
    editSourceTitle: "Change source",
    sourcesOnServerNote:
      "Sources are kept in this drive, for everyone. Changing one needs you to be signed in and online.",
    sourcesLoading: "Loading the sources…",
    sourcesEmpty:
      "No sources yet. Add one, so the daily Watch job has something to check.",
    sourcePresetsHeading: "Sources this app knows",
    sourcePresetsNote:
      "Public sources that can be added as they are. Each has something to watch for.",
    sourcePresetAdd: "Add",
    sourceTitleLabel: "Name",
    sourceTitlePlaceholder: "e.g. Regional Innovation Fund",
    sourceUrlLabel: "Web address",
    sourceUrlPlaceholder: "https://funder.example/calls",
    sourceReaderLabel: "How it is read",
    sourceReaderNone: "By hand: a person adds its calls",
    sourceReaderEuPortal: "The EU Funding & Tenders search",
    sourceReaderWebPage: "A web page",
    sourceReaderCordis: "The CORDIS list of winners",
    sourceReaderNoneNote:
      "Nothing checks this source. A person adds its calls by link or file.",
    sourceReaderEuPortalNote:
      "Read from the portal's search every day. No AI takes part.",
    sourceReaderWebPageNote:
      "Code checks every day whether the page changed. Only then does AI list the calls on it.",
    sourceReaderCordisNote:
      "A list of who won, for recording results and past awards. It gives no calls.",
    sourceGivesWinners: "Winners",
    sourceTitleRequired: "Give the source a name.",
    sourceUrlInvalid:
      "Enter a web address that starts with https:// or http://.",
    sourceUrlRequired: "A source that is read needs a web address.",
    sourceReaderGivesOther:
      "The CORDIS list gives winners. The other two readers give calls.",
    sourceWatchLabel: "Watch this source",
    sourceOff: "Off",
    sourceByHand: "Added by hand",
    sourceNotChecked: "Not checked yet",
    sourceNotCheckedNote: "Its first check comes with the next daily run.",
    sourceWorking: "Working",
    sourceLate: "Not checked for over a day",
    sourceFailed: "Failed",
    sourceOffNote: "Nothing checks this source while it is off.",
    sourceLastCheck: "Last check {when}",
    sourceFoundOne: "1 found",
    sourceFoundMany: "{n} found",
    sourceLastWorked: "Last worked {when}",
    sourceNeverWorked: "It has never worked.",
    sourceLastWorkedUnknown: "When it last worked is not known.",
    sourceTrapEuPortal:
      "Its deadlines give a day and no time, and now and then it lists a call whose deadlines have all passed.",
    sourceTrapNlnet:
      "NLnet bans AI in writing a proposal, even for ideas, shortening and translation.",
    sourceTrapAris:
      "Mostly useful when a Slovenian partner leads the application.",
    sourceTrapInnosuisseCalls:
      "So far this page was only checked to load. Nobody has read calls from it automatically yet.",
    sourceTrapInnosuisseStartUp:
      "Start-up projects have no deadline: an application goes in at least eight weeks before a meeting of the council.",
    sourceTrapMozilla:
      "Mozilla refuses automated requests, so a person adds its calls by link or file.",
    sourceTrapHorizonWinners:
      "It lists winners, not calls, as a zip of semicolon-separated files.",
    savedToast: "Saved.",
    rightSignIn: "Sign in to change this.",
    rightNotListed:
      "Only a person on the people list can change this. Ask a decider to add you.",
    rightDecider:
      "Only a person who may decide can change this. Who may decide: {names}.",
    rightDeciderNobody: "Only a person who may decide can change this.",
    addressTaken: "Another person on the list already has this address.",
    deciderNoAddress:
      "May decide, but has no address, so can't sign anything. Add an address.",
    deciderNeedsAddress:
      "A person who may decide needs an address to sign their decisions.",
    demoteTitle: "Stop this person deciding?",
    demoteBody:
      "{name} will no longer decide here or on any application. Every application takes the new list first.",
    demoteConfirm: "Stop deciding",
    aiOffTitle: "The limit is zero, so AI is off until a decider raises it.",
    aiOffBody: "Until then:",
    spentInMonth: "Spent in {month}",
    spendingEarlierHeading: "Earlier months",
    spendingMonth: "Month",
    spendingSpent: "Spent",
    erasureConfirmTitle: "Confirm erasure",
    erasureConfirmBody:
      "Confirm only after an admin has verified that this document is erased for good. It then leaves this list, and that can't be undone.",
    erasureWhyNoConnection: "No erasure connection is configured.",
    erasureWhyNotConfirmed: "The erasure request was not confirmed.",
    keptDocumentLabel: "Document (optional)",
    keptDocumentNone: "No document",
    keptDocumentGone: "A document no longer in this drive",
    keptKindCompany: "Company",
    keptKindEvidence: "Evidence",
    keptKindApplication: "Application",
    keptKindCall: "Call",
    accessPeopleNeedEdit:
      "Everyone on the people list needs Edit access to this drive to work on grants. An admin can check it here.",
    accessPeopleWithoutEditTitle:
      "These people are on the people list but can't change this drive",
    accessNoGrant: "No access",
    accessOnlyLevel: "Only {level}",
    accessGiveEdit: "Give {who} Edit access",
    sourceFoundNothing: "Found nothing",
    sourceFoundNothingNote:
      "The last check, {when}, found nothing. An empty list usually means the page changed: open it to check.",
    sourceWinnersNeedReader:
      "A list of winners is read only by the CORDIS reader. Choose that reader, or make this a source of calls.",
    sourceDelete: "Delete",
    sourceDeleteTitle: "Delete this source?",
    sourceDeleteBody:
      "{name} is deleted for everyone, with what its checks recorded. This can't be brought back. To stop checking it for now, turn Watch off instead.",
    sourceDeleted: "Source deleted.",
    sourcesSignIn: "Sign in to add, change or delete a source.",
  },
  chat: {
    entry: "Ask the agent",
    closeAgent: "Close the agent",
    title: "Ask the agent",
    clear: "Clear",
    defaultDrive: "this Grant Management drive",
    defaultVault: "named in Settings",
    readsDrive: "Reads {drive}",
    readsVaultAnd: "and the vault {vault}",
    readsVaultNone: "No vault named in Settings",
    readsVaultLocked: "No access to the vault {vault}",
    aiWithheld:
      "Some records stayed closed to AI: an application opens to AI once a decider allows it, and a call whose funder bans AI stays closed.",
    connecting: "Connecting to the agent…",
    unreachableTitle: "The agent isn't available right now",
    unreachableRetry: "Trying again by itself…",
    autoOn:
      "Auto-approve is on: ordinary changes run without asking; your decisions and deletes still ask. Turn it off in Set-up.",
    autoOff:
      "Anything that changes a record asks you first, the steps that are yours included.",
    welcome: {
      hi: "Hi {name}. ",
      ask: "Ask about your calls, applications and the vault.",
      askLocked: "Ask about your calls, applications and company records.",
      reads: "It reads this drive and the vault.",
      readsLocked:
        "It reads this drive. You don't have access to the vault, so it can't read it.",
      readsNoVault:
        "It reads this drive. No vault is named in Settings, so it can't read vault notes.",
      autoOn:
        "Auto-approve is on, so it makes ordinary changes you ask for without asking you first. Your decisions and deletes still ask.",
      autoOff: "Anything that changes a record asks you first.",
      promise:
        "Your approval governs every change, and Grant Management has no undo controls.",
      kept: "While you are signed in, this browser keeps your conversation, without what the records said, and forgets it when you sign out. Keys you add stay in this browser.",
    },
    suggestions: [
      "What needs my attention?",
      "Which applications need answers?",
      "What changed this week?",
    ],
    setup: {
      title: "Set-up",
      whatReads: "What the agent reads",
      thisDrive: "this drive",
      vaultLabel: "the vault",
      noVault: "No vault named in Settings",
      noAccess: "no access",
      lockedNote:
        "You don't have access to this vault, so the agent can't read it. An admin of the vault can give you access.",
      noVaultNote:
        "Name a knowledge vault in Settings so the agent can read its notes too.",
      openSettings: "Open Settings",
    },
    states: {
      onServer: "On for you in this workspace",
      notHere: "Not here",
      ownKey: "Your own key",
      addInSetup: "Add it in Set-up",
      addBelow: "Add it below",
      ownKeyTitle: "Use your own key in this browser",
      ownKeyBody:
        "The agent isn't set up for you here. With your own key from OpenRouter, it runs in this browser, for you only.",
      addKey: "Add your key",
      noKeyTitle: "No key yet",
      noKeyBody:
        "The agent needs an OpenRouter key before it can start. An admin adds it once, in Set-up.",
      key: "A key",
      addAdminKey: "Add the key",
    },
    keyCard: {
      title: "OpenRouter key",
      set: "Set",
      notSet: "Not set",
      setOn: "set {day}",
      model: "model {model}",
      text: "The agent needs a key from OpenRouter. An admin adds it once, for all admins of this workspace.",
      demoKey: "Use the included key",
      orAddOwn: "or add your own below",
      newKey: "New key",
      keyLabel: "Key",
      placeholder: "sk-or-v1-…",
      help: "Tested with OpenRouter before it is kept.",
      saveAndTest: "Save and test",
      testing: "Testing…",
      cancel: "Cancel",
      reassure:
        "Stored encrypted in your workspace and never shown again. The agent never sees it.",
      removeQuestion: "Remove the key?",
      removeBody:
        "The agent stops for everyone in this workspace until a new key is set.",
      removeKey: "Remove key",
      keepIt: "Keep it",
      replaceKey: "Replace key",
      removeInfo: "Removing it stops the agent until a new key is set.",
      autoApprove: "Auto-approve",
      autoHelp:
        "When on, the agent makes ordinary changes you ask for without asking you first. Your decisions, Settings, privacy labels and deletes always ask. It is yours alone, in this browser.",
    },
    ownKey: {
      title: "Your OpenRouter key",
      set: "Set",
      notSet: "Not set",
      inThisBrowser: "in this browser",
      text: "The agent isn't set up for you here. With your own key from OpenRouter, it runs in this browser instead.",
      newKey: "New key",
      keyLabel: "Key",
      placeholder: "sk-or-v1-…",
      helpNew:
        "Tested with OpenRouter before it is kept. The test spends nothing.",
      helpReplace: "Your current key stays until this one passes the test.",
      saveAndTest: "Save and test",
      testing: "Testing…",
      cancel: "Cancel",
      modelLabel: "Model",
      modelHelp: "An OpenRouter model id, such as {model}.",
      useModel: "Use this model",
      removeQuestion: "Remove your key from this browser?",
      removeBody:
        "The agent stops until you add a key again. The key itself stays valid at OpenRouter.",
      removeKey: "Remove key",
      keepIt: "Keep it",
      replaceKey: "Replace key",
      changeModel: "Change model",
      reassure:
        "Your key stays in this browser, for you only, and goes only to OpenRouter. The agent never sees it.",
      adminNote:
        "An admin can set a key for the workspace instead, which is safer.",
      refused: "OpenRouter didn't accept this key. Check it and try again.",
      unreachable:
        "We couldn't reach OpenRouter. Check your connection and try again.",
    },
    view: {
      clear: "Clear",
      openBeside: "Open beside",
      openBesideTitle:
        "Open beside: the chat stays open beside the current screen",
      openFull: "Open full view",
      openSetUp: "Open set-up",
      backToConversation: "Back to the conversation",
      setUpTitle: "Set-up",
      closeSetUp: "Close set-up",
      openSetUpTitle: "Set-up: the key and auto-approve",
      ready: "Ready",
    },
    settingsNeverDeleted:
      "The settings document is never deleted; change its values instead.",
    local: {
      whoAnswers: "Who answers",
      thisServer: "This server",
      openRouter: "OpenRouter",
      connectOwn: "Connect your own model",
      changingNote:
        "Changing connections clears the conversation and keeps your switches.",
      yourOwnModel: "Your own model",
      other: "Other",
      baseUrl: "Base URL",
      baseUrlAria: "Server base URL",
      apiKeyOptional: "API key (optional)",
      apiKeyAria: "Server API key",
      tryNote:
        "Try asks this server for its models. The key goes only to this server and is kept in this browser when you connect.",
      errors: {
        unreachable: "The server didn’t answer.",
        refused: "The server refused access. Check the key.",
        invalid:
          "Enter a valid server address. A server on another machine needs https.",
        failed: "The server couldn’t list its models.",
        model: "Enter a valid model ID.",
      },
      hint: {
        check:
          "Check that the server is running and allow local network access if prompted.",
        ollamaBefore: "Restart Ollama with ",
        lmstudio: "Turn on Enable CORS in LM Studio’s server settings.",
        corsBefore: "The server has to accept calls from this page, ",
        corsAfter:
          ", in its CORS settings. A desktop app can reach a server that a web page cannot: the browser asks the server for this permission first. For a server on this computer without such a setting, run Grant Management’s pass-through in front of it and try again:",
      },
      searchModels: "Search models",
      modelLabel: "Model",
      serverModelAria: "Server model",
      noMatches: "No matches",
      noModels: "No models listed. Enter a model ID",
      serverModelIdAria: "Server model ID",
      throughNote:
        "{host} does not accept calls from web pages, so Grant Management reaches it through the pass-through running on this computer, {local}.",
      disclosureLocal:
        "With a model running locally, your messages and what the agent reads stay on this machine.",
      disclosureRemote: "Your messages and what the agent reads go to {host}.",
      toolNote:
        "Choose a model that supports tool calling to work with grants.",
      try: "Try server",
      trying: "Trying…",
      connect: "Connect",
      cancel: "Cancel",
      removeServer: "Remove server",
      removeQuestion: "Remove this server and its key from this browser?",
      keepIt: "Keep it",
      storageFailed:
        "Storage unavailable. This change only lasts until reload.",
      hostModel: "{host} · {model}",
    },
    preview: {
      drive: "Grant Management",
      vault: "Team knowledge vault",
      question: "What needs my attention today?",
      answer:
        "Two go/no-go decisions are overdue and one question is waiting. The nearest cut-off is Coastal Microgrid Resilience Pilot on Friday at 17:00 CET.",
      citationKind: "source",
      citationTitle: "Coastal microgrid eligibility notes",
      citationFound: "Found with 1 search of the vault.",
      approvalTitle: "Approve addActions on Green Workshop pilot?",
      approvalDetail:
        '{\n  "documentId": "app-1",\n  "actions": [{ "type": "CONFIRM_BRIEF" }]\n}',
      approve: "Approve",
      reject: "Reject",
      approveAll: "Approve all",
      approved: "Approved — the change was sent.",
      rejected: "Rejected — nothing was sent.",
      placeholder: "Ask about calls, applications or the vault…",
      send: "Send",
      cannedReply:
        "Here is what the preview records show. This is fictional data and no live model ran.",
      keySet: "sk-or-v1-…0000",
      keyModel: "qwen/qwen3-max",
      invented: "Fictional preview · No live AI or submissions",
      toolName: "getDocumentModels",
      toolArgs: '{"driveId":"power-grants"}',
    },
    noTools: "We couldn't start the agent. Please try again.",
    faults: {
      keyOver:
        "OpenRouter doesn't accept this key any more. Replace it in Set-up.",
      noKey: "The agent has no key yet. Add one in Set-up.",
      noIncludedKey: "There is no included key any more. Add your own.",
      providerAway:
        "We couldn't reach OpenRouter. Please try again in a moment.",
      notHere: "The agent isn't available here yet.",
      adminsOnly: "Only admins can use the agent here.",
    },
    notReady: "This drive is still loading. Try again in a moment.",
  },
  showcase: {
    skip: "Skip to content",
    pages: ["Screens", "Foundations", "Components", "Guidance"] as const,
    reset: "Reset",
    caption:
      "Interactive preview · Fictional data only · No live AI or submissions",
    tryFlow: "Walk through an application",
  },
} as const;
