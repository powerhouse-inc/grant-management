// @ts-check
import config from "../../powerhouse.config.json" with { type: "json" };

// Grant Management: the Grant Management drive's icon, shown on its card on
// Connect's home page and beside it in the sidebar. A data URI, so Connect
// shows it from any origin. Inlined because a host file may import only
// powerhouse.config.json and other host files; editors/grant-management/kit/
// app-icon.ts exports the same value and a test keeps the two equal.
const GRANT_MANAGEMENT_DRIVE_ICON =
  "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22512%22%20height%3D%22512%22%20viewBox%3D%220%200%20512%20512%22%20id%3D%22grant-management-app-icon%22%3E%0A%20%20%3Ctitle%3EGrant%20Management%3C%2Ftitle%3E%0A%20%20%3Cdefs%3E%0A%20%20%20%20%3ClinearGradient%20id%3D%22gm-tile%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%221%22%20y2%3D%221%22%3E%0A%20%20%20%20%20%20%3Cstop%20offset%3D%220%22%20stop-color%3D%22%231ea070%22%2F%3E%0A%20%20%20%20%20%20%3Cstop%20offset%3D%221%22%20stop-color%3D%22%230f6148%22%2F%3E%0A%20%20%20%20%3C%2FlinearGradient%3E%0A%20%20%3C%2Fdefs%3E%0A%20%20%3Crect%20width%3D%22512%22%20height%3D%22512%22%20rx%3D%2268%22%20fill%3D%22url(%23gm-tile)%22%2F%3E%0A%20%20%3Cg%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%2222%22%3E%0A%20%20%20%20%3Cpath%20stroke%3D%22%23ffffff%22%20d%3D%22M312%20108H146c-14%200-24%2010-24%2024v248c0%2014%2010%2024%2024%2024h92%22%2F%3E%0A%20%20%20%20%3Cpath%20stroke%3D%22%23ffffff%22%20d%3D%22M312%20108v64h64l-64-64Z%22%2F%3E%0A%20%20%20%20%3Cpath%20stroke%3D%22%23ffffff%22%20d%3D%22M376%20172v58%22%2F%3E%0A%20%20%20%20%3Cpath%20stroke%3D%22%23ffffff%22%20d%3D%22M174%20218h108M174%20274h74%22%2F%3E%0A%20%20%20%20%3Ccircle%20cx%3D%22332%22%20cy%3D%22336%22%20r%3D%2266%22%20stroke%3D%22%23ffd25c%22%2F%3E%0A%20%20%20%20%3Cpath%20stroke%3D%22%23ffd25c%22%20d%3D%22M303%20336l20%2020%2039-40%22%2F%3E%0A%20%20%3C%2Fg%3E%0A%3C%2Fsvg%3E";

// Power BD, whose funding leads Grant Management can import once (ADR 0007).
const HAS_POWER_BD = (config.packages ?? []).some(
  (entry) => entry.packageName === "@powerhousedao/power-bd",
);

/** @satisfies {PHHost} */
export default {
  name: "grant-management-switchboard",

  runner: {
    module: "@powerhousedao/ph-cli/runners/switchboard",
    port: config.reactor?.port ?? 4001, // referenced — single value store

    // THE COMPOSITION — the switchboard defaults, each line removable (a
    // curated API deletes what it does not serve). Presence is activation.
    plugins: [
      "@powerhousedao/switchboard/plugins/mcp",
      "@powerhousedao/switchboard/plugins/attachments",
      "@powerhousedao/switchboard/plugins/workflows",
      "@powerhousedao/switchboard/plugins/privacy",
      // Creates the Grant Management connections and workflows once the
      // Switchboard's drives are ready, while the Workflows drive has none.
      // With sign-in on it needs a separate publisher (GRANTS_PUBLISHER_TOKEN
      // and GRANTS_PUBLISHER_KEYPAIR, never the Switchboard's own key) and
      // GRANTS_APP_URL. Turn it off with GRANTS_SEED_WORKFLOWS=0.
      "./hosts/switchboard/plugins/grants-workflows.js",
    ],
  },

  // `auth` is read from powerhouse.config.json by the server itself.
  // `protocol` is SINGLE-SOURCED: this references the same connect.reactor
  // block of powerhouse.config.json that the connect host receives via its
  // config — one store for the replay/admission consensus, projected here
  // onto the server's REACTOR_* / CREATE_SIGNATURE_POLICY env. A pre-set env
  // var contradicting it fails boot by name.
  reactor: {
    protocol: config.connect?.reactor ?? {},
    // The drive this switchboard serves. The cli/desktop compounds read this
    // list and point Connect at it (as a remote client / remote drive), so
    // the drive is OWNED in exactly one place.
    drives: [
      {
        // Its own slug: Connect's local default drive is "powerhouse", and
        // Connect routes /d/<slug> to the first drive with that slug. Only
        // this local drive's address: the server works for every drive whose
        // preferred editor is "grant-management", whatever its slug (ADR 0023).
        slug: "grant-management",
        name: "Grant Management",
        icon: GRANT_MANAGEMENT_DRIVE_ICON,
        preferredEditor: "grant-management",
      },
      // Power BD is optional: its drive exists only where
      // powerhouse.config.json installs the package (see SETUP.md). The slug
      // is the one Power BD's drive has on a shared server, so a copy of that
      // drive is used as it is instead of a second, empty one being made.
      ...(HAS_POWER_BD
        ? [{ slug: "powerbd", name: "PowerBD", preferredEditor: "power-bd" }]
        : []),
    ],
  },
};
