import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useRenownAuth,
  useSearchParams,
  useSetSearchParams,
} from "@powerhousedao/reactor-browser";
import { GrantApplication } from "document-models/grant-application";
import { GrantCall } from "document-models/grant-call";
import { GrantSource } from "document-models/grant-source";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
import { GrantSettings } from "document-models/grant-settings";
import { TriangleAlert } from "lucide-react";
import { driveIconToSet } from "../kit/app-icon.js";
import {
  addressNamesRoute,
  openingSpot,
  spotStore,
  type ChatOpen,
} from "../kit/chat/last-spot.js";
import { planDriveSetup } from "../kit/drive-plan.js";
import {
  setUpDrive,
  setUpStateNow,
  type SetUpState,
} from "../kit/init-drive.js";
import { blockedBy, blockingOf } from "../lib/call/requests.js";
import { countOpen } from "../lib/calls/applications.js";
import type { NowCall } from "../lib/now/suggestion.js";
import { lastScan } from "../lib/now/scan.js";
import { groupDriveCompanies } from "../lib/companies.js";
import {
  GRANTS_NOW_QUERY,
  GRANTS_NOW_QUERY_WITHOUT_HEALTH,
  lacksJobHealth,
  type GrantsNowData,
} from "../lib/grants-types.js";
import {
  ROUTE_KEYS,
  canGoBack,
  navOf,
  paramsOfRoute,
  routeFromParams,
  routeOfNav,
  startTrail,
  trailMoved,
  trailOpened,
  type CallFocus,
  type Route,
} from "../lib/routes.js";
import { isIndexedDrive } from "../lib/indexed-drive.js";
import { hasDeciderWithAddress } from "../lib/settings.js";
import { useGrantsQuery } from "../lib/use-grants.js";
import { useSwitchboardAddress } from "../lib/use-switchboard-address.js";
import { Button, Callout, Panel } from "../ui/components.js";
import { strings } from "../ui/strings.js";
import { readServerDrive } from "./access/accessApi.js";
import { RowDrafts } from "./application/RowDrafts.js";
import { ApplicationScreen } from "./application/ApplicationScreen.js";
import { ApplicationsScreen } from "./applications/ApplicationsScreen.js";
import { AppShell } from "./AppShell.js";
import { AgentView } from "./chat/AgentView.js";
import { ChatDock } from "./chat/ChatDock.js";
import { WorkflowStatusPill } from "./WorkflowStatusPill.js";
import { ChatEntry } from "./chat/ChatEntry.js";
import { ChatHolder } from "./chat/ChatHolder.js";
import {
  browserStorage,
  useChatPresentation,
  usePerson,
} from "./chat/useChatChoices.js";
import { CallScreen } from "./call/CallScreen.js";
import { CallsScreen } from "./calls/CallsScreen.js";
import type { Actor } from "./calls/ServerNotice.js";
import { CompanyScreen } from "./CompanyScreen.js";
import {
  useDriveBackend,
  useDriveDocuments,
  useDriveIcon,
  useDriveNodes,
  useDriveProblem,
  useDriveHeader,
  useDriveWritable,
  useDriveWrite,
  useRefreshDrive,
} from "./data/driveData.js";
import { sendToApplication } from "./call/writes.js";
import { applicationsToRecheck } from "../lib/companies.js";
import { FirstRunScreen } from "./FirstRunScreen.js";
import { AddCallDialog } from "./now/AddCallDialog.js";
import { NowScreen } from "./now/NowScreen.js";
import {
  addFoldersOnServer,
  createOnServer,
  setIconOnServer,
} from "./serverWrites.js";
import { SettingsScreen } from "./SettingsScreen.js";

/** How often the Now list is read again while the app is open. */
const NOW_REFRESH_MS = 60_000;

/** Where each person last was in each drive, and whether the chat was open, in this browser. */
const spots = spotStore(browserStorage);

const addressKeyOf = (params: Record<string, string | undefined>) =>
  JSON.stringify(ROUTE_KEYS.map((key) => params[key] ?? ""));

const routeKeyOf = (route: Route) => addressKeyOf(paramsOfRoute(route));

type GrantManagementAppProps = {
  driveId: string;
};

/**
 * The Grant Management workspace of one drive. It reads the drive's
 * own documents from the Switchboard server that holds it, the Now list from
 * the server, and the screen to show from the address bar.
 */
export function GrantManagementApp({ driveId }: GrantManagementAppProps) {
  const rawNodes = useDriveNodes();
  const rawDocuments = useDriveDocuments();
  const problem = useDriveProblem();
  const refresh = useRefreshDrive();
  const backend = useDriveBackend();
  const writable = useDriveWritable();
  const icon = useDriveIcon();
  const driveHeader = useDriveHeader();
  const auth = useRenownAuth();
  const params = useSearchParams();
  const setParams = useSetSearchParams();
  const person = usePerson();
  const switchboardAddress = useSwitchboardAddress();
  // Where this person last was here, restored before the first render so a
  // return from a vault citation finds the screen and the chat as they were.
  const [opening] = useState(() =>
    openingSpot(
      {
        namesRoute: addressNamesRoute(params),
        route: routeFromParams(params),
      },
      spots.read(driveId, person),
    ),
  );
  const [route, setRoute] = useState<Route>(opening.route);
  const [addCallOpen, setAddCallOpen] = useState(false);
  // The agent: in full view it replaces the screen; beside, a panel that
  // stays open across screens. "Ask the agent" opens the person's choice.
  const [presentation, setPresentation] = useChatPresentation();
  const [chatBeside, setChatBeside] = useState(opening.chat === "side");
  const [atAgent, setAtAgent] = useState(opening.chat === "full");
  // The company last chosen, kept while other screens show.
  const [chosenCompanyId, setChosenCompanyId] = useState<string | null>(null);
  // The screens opened inside the app, moved by the browser's Back and
  // Forward too, so in-app Back knows whether it has somewhere to go.
  const trail = useRef(startTrail(routeKeyOf(opening.route)));

  const plan = rawNodes === undefined ? undefined : planDriveSetup(rawNodes);
  const needsSetUp =
    plan !== undefined &&
    (plan.folders.length + plan.singletons.length > 0 ||
      driveIconToSet(icon) !== null);
  const [setUpState, setSetUpState] = useState<SetUpState>("idle");
  // Once nothing is missing, a later loss (such as the settings document)
  // sets the drive up again.
  const setUpNow = setUpStateNow(setUpState, needsSetUp);
  if (setUpNow !== setUpState) setSetUpState(setUpNow);

  useEffect(() => {
    if (!needsSetUp || !backend || !writable || setUpState !== "idle") return;
    void setUpDrive(driveId, {
      loadDrive: () => readServerDrive(backend.base, driveId),
      addFolders: (names) => addFoldersOnServer(backend.base, driveId, names),
      addDocument: (name, type) =>
        createOnServer(backend.base, driveId, name, type),
      setIcon: (next) => setIconOnServer(backend.base, driveId, next),
    })
      .then(() => backend.live.syncTree())
      .then(() => setSetUpState("done"))
      .catch((error: unknown) => {
        console.error("Grant Management: drive set-up failed", error);
        setSetUpState("failed");
      });
  }, [driveId, needsSetUp, backend, writable, setUpState]);

  // A new search keeps the screen where it is, with the search box in focus.
  const routeKey = JSON.stringify(
    route.screen === "calls" ? { ...route, search: undefined } : route,
  );

  // The query the address named when the page last synced with it.
  const syncedAddress = useRef(addressKeyOf(params));
  const restoredAddress = useRef(false);
  const addressKey = addressKeyOf(params);

  // The address named no route: put the restored one there so a reload and a
  // shared link keep it.
  useEffect(() => {
    if (restoredAddress.current) return;
    restoredAddress.current = true;
    if (addressNamesRoute(params)) return;
    const wanted = routeKeyOf(opening.route);
    if (addressKeyOf(params) === wanted) return;
    syncedAddress.current = wanted;
    trail.current = trailOpened(trail.current, wanted, true);
    setParams(paramsOfRoute(opening.route), { replace: true });
  }, [opening.route, params, setParams]);

  // Back and Forward, and any other rewrite of the address, move the screen.
  useEffect(() => {
    if (syncedAddress.current === addressKey) return;
    syncedAddress.current = addressKey;
    trail.current = trailMoved(trail.current, addressKey);
    const next = routeFromParams(params);
    setRoute((prev) => (routeKeyOf(prev) === routeKeyOf(next) ? prev : next));
  }, [addressKey, params]);

  const showRoute = useCallback(
    (next: Route, options?: { replace?: boolean }) => {
      setRoute(next);
      syncedAddress.current = routeKeyOf(next);
      setParams(paramsOfRoute(next), { replace: options?.replace });
    },
    [setParams],
  );

  const go = useCallback(
    (next: Route, options?: { replace?: boolean }) => {
      const key = routeKeyOf(next);
      // Opening the screen already shown adds no entry to go back through.
      const replace =
        options?.replace === true || key === syncedAddress.current;
      trail.current = trailOpened(trail.current, key, replace);
      showRoute(next, { replace });
    },
    [showRoute],
  );

  /** Back to where the person came from, or to `fallback` after a reload or a shared link. */
  const back = useCallback(
    (fallback: Route) => {
      if (canGoBack(trail.current)) {
        // The address change that follows moves the trail back a step.
        window.history.back();
      } else {
        trail.current = trailOpened(trail.current, routeKeyOf(fallback), true);
        showRoute(fallback, { replace: true });
      }
    },
    [showRoute],
  );

  // Keep where this person was, and whether the chat was open, for the next
  // time this drive opens: from Connect's sidebar, or Back from the vault.
  const chatState: ChatOpen = atAgent ? "full" : chatBeside ? "side" : "closed";
  useEffect(() => {
    spots.write(driveId, person, { route, chat: chatState });
  }, [driveId, person, route, chatState]);

  const settingsDoc = useMemo(
    () => rawDocuments?.find(GrantSettings.utils.isDocumentOfType),
    [rawDocuments],
  );

  const companies = useMemo(() => {
    const nodes = rawNodes ?? [];
    const documents = rawDocuments ?? [];
    const companyDocs = documents.filter(GrantCompany.utils.isDocumentOfType);
    const evidenceDocs = documents.filter(GrantEvidence.utils.isDocumentOfType);
    return groupDriveCompanies(nodes, companyDocs, evidenceDocs);
  }, [rawNodes, rawDocuments]);

  const applications = useMemo(
    () => (rawDocuments ?? []).filter(GrantApplication.utils.isDocumentOfType),
    [rawDocuments],
  );

  const write = useDriveWrite();
  /**
   * A changed or confirmed fact can change a check, so the company's open
   * applications ask the refresh job to judge again. A refused request only
   * means the checks stay as they were until the next refresh.
   */
  const recheckCompany = (companyId: string) => {
    for (const id of applicationsToRecheck(applications, companyId)) {
      void sendToApplication(
        write,
        id,
        GrantApplication.actions.requestRefresh({
          at: new Date().toISOString(),
        }),
        Boolean(auth.address),
      );
    }
  };

  const ready =
    settingsDoc !== undefined &&
    hasDeciderWithAddress(settingsDoc.state.global.people);

  // A server older than this app refuses the runtime's health; Now then
  // goes on without it rather than going blank.
  const [olderServer, setOlderServer] = useState(false);
  const now = useGrantsQuery<GrantsNowData>(
    olderServer ? GRANTS_NOW_QUERY_WITHOUT_HEALTH : GRANTS_NOW_QUERY,
    { driveId },
    { skip: !ready, refreshMs: NOW_REFRESH_MS },
  );
  if (!olderServer && lacksJobHealth(now.problem?.message)) {
    setOlderServer(true);
  }
  /** What can stop the jobs, so a screen waiting on one can say why. */
  const blocking = useMemo(() => blockingOf(now.data?.grantsNow), [now.data]);
  /** The calls, for the requests Now shows while they wait. */
  const calls = useMemo(
    () =>
      (rawDocuments ?? [])
        .filter(GrantCall.utils.isDocumentOfType)
        .map((document): NowCall => ({
          ...document.state.global,
          id: document.header.id,
        })),
    [rawDocuments],
  );
  /** The last time the watched sources were read, for Now. */
  const scan = useMemo(
    () =>
      lastScan(
        (rawDocuments ?? [])
          .filter(GrantSource.utils.isDocumentOfType)
          .map((document) => ({
            ...document.state.global,
            id: document.header.id,
          })),
        (rawDocuments ?? [])
          .filter(GrantCall.utils.isDocumentOfType)
          .map((document) => ({
            sourceId: document.state.global.sourceId,
            createdAt: document.header.createdAtUtcIso,
          })),
      ),
    [rawDocuments],
  );

  // The first read is suspended on; a failed read has no documents to show.
  if (rawDocuments === undefined) {
    return (
      <main className="gm-entry">
        <div className="gm-first-run">
          <header className="gm-stack">
            <h1 tabIndex={-1}>
              {problem ? strings.drive.problemTitle : strings.drive.loading}
            </h1>
            {problem && <p role="alert">{problem}</p>}
          </header>
          {problem && (
            <Panel className="gm-stack">
              <div className="gm-actions">
                <Button onClick={refresh}>{strings.common.tryAgain}</Button>
              </div>
            </Panel>
          )}
        </div>
      </main>
    );
  }

  if (needsSetUp && writable && setUpState === "idle") {
    return (
      <main className="gm-entry">
        <div className="gm-first-run">
          <header className="gm-stack">
            <h1 tabIndex={-1}>{strings.drive.loading}</h1>
          </header>
        </div>
      </main>
    );
  }

  if (needsSetUp && writable && setUpState === "failed") {
    return (
      <main className="gm-entry">
        <div className="gm-first-run">
          <header className="gm-stack">
            <h1 tabIndex={-1}>{strings.drive.problemTitle}</h1>
            <p role="alert">{strings.drive.setUpFailed}</p>
          </header>
          <Panel className="gm-stack">
            <div className="gm-actions">
              <Button onClick={() => setSetUpState("idle")}>
                {strings.common.tryAgain}
              </Button>
            </div>
          </Panel>
        </div>
      </main>
    );
  }

  if (!settingsDoc || !ready) {
    return (
      <FirstRunScreen
        hasCompany={companies.length > 0}
        existingSettings={settingsDoc}
      />
    );
  }

  const settings = settingsDoc.state.global;
  const mine = (address: string | null | undefined) =>
    address != null &&
    auth.address !== undefined &&
    address.toLowerCase() === auth.address.toLowerCase();
  const actor: Actor = {
    signedIn: Boolean(auth.address),
    mayDecide: settings.people.some(
      (person) => person.mayDecide && mine(person.address),
    ),
    deciders: settings.people
      .filter((person) => person.mayDecide && person.address)
      .map((person) => person.name),
  };

  const routeCompanyId = route.screen === "company" ? route.companyId : null;
  const wantedCompanyId = routeCompanyId ?? chosenCompanyId;
  const activeCompany =
    companies.find((entry) => entry.company.header.id === wantedCompanyId) ??
    companies.at(0);
  const activeCompanyId = activeCompany?.company.header.id ?? null;

  const openCall = (
    callId: string,
    applicationId: string | null,
    focus?: CallFocus,
  ) =>
    go({
      screen: "call",
      callId,
      applicationId,
      ...(focus === undefined ? {} : { focus }),
    });

  // An arrow function, so the checks above still hold inside it.
  const renderScreen = () => {
    switch (route.screen) {
      case "now":
        return (
          <NowScreen
            onAddCall={() => setAddCallOpen(true)}
            query={now}
            applications={applications}
            companies={companies}
            people={settings.people}
            calls={calls}
            blocking={blocking}
            scan={scan}
            suggesting={settings.suggesting}
            hasVault={settings.vaultDriveId != null}
            address={auth.address}
            switchboardAddress={switchboardAddress}
            actor={actor}
            go={go}
          />
        );
      case "calls":
        return (
          <CallsScreen
            driveId={driveId}
            show={route.show}
            onShow={(show) =>
              go(
                {
                  screen: "calls",
                  show,
                  ...(route.search === undefined
                    ? {}
                    : { search: route.search }),
                },
                { replace: true },
              )
            }
            search={route.search ?? ""}
            onSearch={(search) =>
              go(
                { screen: "calls", show: route.show, search },
                { replace: true },
              )
            }
            companies={companies}
            applications={applications}
            companyId={activeCompanyId}
            suggesting={settings.suggesting}
            onOpenCall={openCall}
            onAddCall={() => setAddCallOpen(true)}
          />
        );
      case "call":
        return (
          <CallScreen
            driveId={driveId}
            callId={route.callId}
            applicationId={route.applicationId}
            focus={route.focus ?? null}
            blocking={blocking}
            onOpenApplication={(applicationId) =>
              go({ screen: "application", applicationId })
            }
            onOpenCompany={(companyId) => go({ screen: "company", companyId })}
            onBack={() => back({ screen: "calls", show: "open" })}
          />
        );
      case "applications":
        return (
          <ApplicationsScreen
            driveId={driveId}
            applications={applications}
            companies={companies}
            go={go}
          />
        );
      case "application":
        return (
          <ApplicationScreen
            driveId={driveId}
            applicationId={route.applicationId}
            blocking={blocking}
            onOpenCall={openCall}
            onBack={() => back({ screen: "applications" })}
          />
        );
      case "company":
        return (
          <CompanyScreen
            driveId={driveId}
            companies={companies}
            selectedCompanyId={activeCompanyId}
            onSelectCompany={(companyId) => {
              setChosenCompanyId(companyId);
              go({ screen: "company", companyId }, { replace: true });
            }}
            people={settings.people}
            onFactsChanged={recheckCompany}
          />
        );
      case "settings":
        return (
          <SettingsScreen
            driveId={driveId}
            settingsDoc={settingsDoc}
            switchboardAddress={switchboardAddress}
            onOpenCall={(callId) => openCall(callId, null)}
            section={route.section}
          />
        );
    }
  };

  const chatShown = chatBeside || atAgent;
  const openAgentFull = () => {
    setChatBeside(false);
    setAtAgent(true);
  };
  const askTheAgent = () => {
    if (chatBeside) setChatBeside(false);
    else if (atAgent) setAtAgent(false);
    else if (presentation === "side") setChatBeside(true);
    else openAgentFull();
  };
  const leaveAgentFull = () => {
    if (presentation === "side") {
      setAtAgent(false);
      setChatBeside(true);
    } else {
      setAtAgent(false);
    }
  };

  const content = (
    <ChatHolder driveId={driveId}>
      <AppShell
        nav={navOf(route)}
        routeKey={routeKey}
        onNavigate={(nav) => {
          setAtAgent(false);
          go(routeOfNav(nav));
        }}
        counts={{
          Now: now.data?.grantsNow.items.length,
          Applications: countOpen(
            applications.map((each) => ({
              id: each.header.id,
              stage: each.state.global.stage,
            })),
          ),
        }}
        companyName={activeCompany?.displayName}
        chat={
          chatBeside && !atAgent ? (
            <ChatDock
              driveId={driveId}
              onClose={() => setChatBeside(false)}
              onFull={() => {
                setPresentation("full");
                openAgentFull();
              }}
            />
          ) : null
        }
        fullView={
          atAgent ? (
            <AgentView
              driveId={driveId}
              onBeside={() => {
                setPresentation("side");
                leaveAgentFull();
              }}
              onOpenSettings={() => {
                setAtAgent(false);
                go({ screen: "settings" });
              }}
            />
          ) : null
        }
        actions={
          <>
            <WorkflowStatusPill now={now.data?.grantsNow} />
            <ChatEntry open={chatShown} onToggle={askTheAgent} />
          </>
        }
      >
        {!atAgent && !isIndexedDrive(driveHeader) && (
          <Callout
            tone="amber"
            role="status"
            icon={<TriangleAlert size={18} aria-hidden />}
            title={strings.drive.notIndexedTitle}
          >
            {strings.drive.notIndexedBody}
          </Callout>
        )}
        {atAgent ? null : renderScreen()}
        {!atAgent && addCallOpen && (
          <AddCallDialog
            calls={calls}
            companies={companies}
            companyId={activeCompanyId}
            people={settings.people.flatMap((person) =>
              person.address
                ? [
                    {
                      address: person.address,
                      name: person.name,
                      mayDecide: person.mayDecide,
                    },
                  ]
                : [],
            )}
            signedIn={actor.signedIn}
            readingBlocked={blockedBy("READING", blocking) !== null}
            onOpenCall={(callId, applicationId) => {
              now.reload();
              openCall(callId, applicationId);
            }}
            close={() => setAddCallOpen(false)}
          />
        )}
      </AppShell>
    </ChatHolder>
  );
  return (
    <RowDrafts key={JSON.stringify([driveId, auth.address?.toLowerCase()])}>
      {content}
    </RowDrafts>
  );
}
