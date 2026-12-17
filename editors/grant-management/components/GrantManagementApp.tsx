import { useCallback, useMemo, useRef, useState } from "react";
import {
  useDocumentsInSelectedDrive,
  useNodesInSelectedDrive,
  useRenownAuth,
  useSearchParams,
  useSetSearchParams,
} from "@powerhousedao/reactor-browser";
import { GrantApplication } from "document-models/grant-application";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
import { GrantSettings } from "document-models/grant-settings";
import { Plus } from "lucide-react";
import { countOpen } from "../lib/calls/applications.js";
import { groupDriveCompanies } from "../lib/companies.js";
import { GRANTS_NOW_QUERY, type GrantsNowData } from "../lib/grants-types.js";
import {
  navOf,
  paramsOfRoute,
  routeFromParams,
  routeOfNav,
  type Route,
} from "../lib/routes.js";
import { hasDeciderWithAddress } from "../lib/settings.js";
import { useGrantsQuery } from "../lib/use-grants.js";
import { strings } from "../ui/strings.js";
import { ApplicationScreen } from "./application/ApplicationScreen.js";
import { ApplicationsScreen } from "./applications/ApplicationsScreen.js";
import { AppShell } from "./AppShell.js";
import { CallScreen } from "./call/CallScreen.js";
import { CallsScreen } from "./calls/CallsScreen.js";
import type { Actor } from "./calls/ServerNotice.js";
import { CompanyScreen } from "./CompanyScreen.js";
import { FirstRunScreen } from "./FirstRunScreen.js";
import { AddCallDialog } from "./now/AddCallDialog.js";
import { NowScreen } from "./now/NowScreen.js";
import { SettingsScreen } from "./SettingsScreen.js";

/** How often the Now list is read again while the app is open. */
const NOW_REFRESH_MS = 60_000;

type GrantManagementAppProps = {
  driveId: string;
};

/**
 * The Grant Management workspace of one company drive. It reads the drive's
 * own documents through the `@powerhousedao/reactor-browser` hooks, the Now
 * list from the server, and the screen to show from the address bar.
 */
export function GrantManagementApp({ driveId }: GrantManagementAppProps) {
  const rawNodes = useNodesInSelectedDrive();
  const rawDocuments = useDocumentsInSelectedDrive();
  const auth = useRenownAuth();
  const params = useSearchParams();
  const setParams = useSetSearchParams();

  const [addCallOpen, setAddCallOpen] = useState(false);
  // The company last chosen, kept while other screens show.
  const [chosenCompanyId, setChosenCompanyId] = useState<string | null>(null);
  // How many screens were opened from inside the app, so Back knows it has somewhere to go.
  const opened = useRef(0);

  const route = useMemo(() => routeFromParams(params), [params]);
  const routeKey = JSON.stringify(route);

  const go = useCallback(
    (next: Route, options?: { replace?: boolean }) => {
      if (!options?.replace) opened.current += 1;
      setParams(paramsOfRoute(next), { replace: options?.replace });
    },
    [setParams],
  );

  /** Back to where the person came from, or to `fallback` after a reload or a shared link. */
  const back = useCallback(
    (fallback: Route) => {
      if (opened.current > 0) {
        opened.current -= 1;
        window.history.back();
      } else {
        setParams(paramsOfRoute(fallback), { replace: true });
      }
    },
    [setParams],
  );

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

  const allDriveNodeNames = useMemo(
    () => (rawNodes ?? []).map((node) => node.name),
    [rawNodes],
  );

  const ready =
    settingsDoc !== undefined &&
    hasDeciderWithAddress(settingsDoc.state.global.people);

  const now = useGrantsQuery<GrantsNowData>(
    GRANTS_NOW_QUERY,
    { driveId },
    { skip: !ready, refreshMs: NOW_REFRESH_MS },
  );

  if (!settingsDoc || !ready) {
    return (
      <FirstRunScreen
        hasCompany={companies.length > 0}
        driveId={driveId}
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

  const openCall = (callId: string, applicationId: string | null) =>
    go({ screen: "call", callId, applicationId });

  // An arrow function, so the checks above still hold inside it.
  const renderScreen = () => {
    switch (route.screen) {
      case "now":
        return (
          <NowScreen
            query={now}
            applications={applications}
            companies={companies}
            people={settings.people}
            suggesting={settings.suggesting}
            address={auth.address}
            actor={actor}
            go={go}
          />
        );
      case "calls":
        return (
          <CallsScreen
            driveId={driveId}
            show={route.show}
            onShow={(show) => go({ screen: "calls", show }, { replace: true })}
            companies={companies}
            applications={applications}
            companyId={activeCompanyId}
            suggesting={settings.suggesting}
            actor={actor}
            onOpenCall={openCall}
          />
        );
      case "call":
        return (
          <CallScreen
            driveId={driveId}
            callId={route.callId}
            applicationId={route.applicationId}
            onOpenApplication={(applicationId) =>
              go({ screen: "application", applicationId })
            }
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
            allDriveNodeNames={allDriveNodeNames}
          />
        );
      case "settings":
        return <SettingsScreen settingsDoc={settingsDoc} />;
    }
  };

  return (
    <AppShell
      nav={navOf(route)}
      routeKey={routeKey}
      onNavigate={(nav) => go(routeOfNav(nav))}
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
      actions={
        route.screen === "now" &&
        now.problem?.kind === "NO_CALLS_DRIVE" ? undefined : (
          <button
            type="button"
            className="gs-create"
            aria-label={strings.shell.addCall}
            title={strings.shell.addCall}
            onClick={() => setAddCallOpen(true)}
          >
            <Plus aria-hidden />
            <span>{strings.shell.addCall}</span>
          </button>
        )
      }
    >
      {renderScreen()}
      {addCallOpen && (
        <AddCallDialog
          driveId={driveId}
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
          onOpenCall={(callId, applicationId) => {
            now.reload();
            openCall(callId, applicationId);
          }}
          close={() => setAddCallOpen(false)}
        />
      )}
    </AppShell>
  );
}
