# Tools navigation and native sidebar integration

This corrects the Tools-only overflow added in PR #24. There is no Tools More
menu, no tuck switches for Tools tabs and no browser-local tuck preference.
The existing Tools name, `daemon-link` install ID, all destinations, legacy
aliases, host selection and feature behavior are preserved.

## Tools design and routes

The shared frame groups its desktop rail into Monitor, Manage, Knowledge and
Support. On narrow screens a labelled Tools destination picker lists every
route, grouped in the same order. All labels remain accessible, including
Paseo Enhancements. Active destinations use weight, background and selected
state; long desktop labels wrap instead of disappearing behind ellipses.
The page container retains its existing maximum width and stable identity.

Destination selection in the main screen now calls the native screen navigation
API with tab/open params. Existing feature screens already use that API. Route
param changes also clear stale fold-outs when returning to a destination without
an open param. The fixture models the same contract with browser history and
reactive params, rather than keeping a separate unchanging initial tab.

Applied the refactoring-ui skill. Audit: 6/10 before, 8/10 after. Group labels,
secondary inactive text, readable settings copy and a bounded mobile dialog
improve orientation and hierarchy. Native device/screen-reader checks remain
outstanding; the fixture icons are synthetic rather than the app’s Lucide icons.

## Real global sidebar boundary

Inspected both the repository compile target `@getpaseo/plugin` 0.11.1 and the
installed 0.19.1 SDK under the CLI's node_modules, especially
`dist/client/contracts.d.ts` and `dist/client/index.d.ts`.

Also inspected the actual installed 0.19.1 web client bundle:
`web-ui/_expo/static/js/web/index-dcf023add163d9b580e7a878e34822a7.js`.
SHA-256: `8c8308e7b34b746f3c625a22f2a125bbd5e2772f9db6d5c1a9001bd46f93138c`.
Its SidebarNavRows module (Metro ID 5018) renders private built-in rows and
PluginSidebarItem. New Workspace uses router.push(buildNewWorkspaceRoute(...));
History uses router.push(buildSessionsRoute()). Search uses the private keyboard
shortcut store. These handlers are not exported through the plugin bridge.

0.19.1 adds addSidebarView, but that replaces the workspace list, not the header.
Sidebar item props still expose only currentScreen, openScreen and openPopover.
Neither SDK exports the native destination inventory, built-in activation
callbacks or global sidebar visibility preferences. addSidebarHeaderItem permits
a contributed row, but cannot make a working More launcher for the native items.
The native macOS 0.19.3 trace supplied by the parent confirms the same boundary.

The required app change must expose native header preferences and let the app
own overflow, activation, persistence and duplicate suppression. The parent owns
that separate app patch; no installed app, daemon or live plugin was changed here.

## Optional host extension

The parent's proposed contract adds an optional no-props component to normal
screen props: `SidebarHeaderPreferences?: React.ComponentType`.
Tools forwards it through the main and feature frames to Paseo Enhancements.
When supplied, that app-owned component renders the real global preferences.
When absent, Tools explains Settings → Sidebar and the missing app extension.
There are no fake toggles, guessed commands, replica destinations, direct host
settings writes or substitute header contributions.

This structural optional prop compiles against 0.11.x. It is a proposed host
extension, not an API claimed to exist in stock 0.19.x. The supplied fixture
proves forwarding and rendering only. It does not prove that an unmodified app
has global More behavior. Native app acceptance belongs to the separate patch.

## Verification

Used synthetic fixtures on isolated Vite port 43207 and the enrolled Mac mini
Ego browser through the private tunnel. Tested at 390 × 844 and 1440 × 844:

- Machines alias deep link with recovery fold-out and Processes deep link.
- Destination selection updates tab params; browser Back restores Processes and
  Forward restores Paseo Enhancements.
- Mobile picker opens with keyboard Enter and pointer input, contains Tab focus,
  dismisses on Escape and returns focus to the destination trigger.
- All ten destinations remain listed, with active state and no horizontal overflow.
- Supplied and absent SidebarHeaderPreferences variants; the synthetic supplied
  component's checkbox responds, and fallback copy is absent when supplied.
- Stable desktop content container and rail across route changes (unit checks).

![Desktop navigation](desktop-tools.png)
![Phone navigation](phone-tools.png)
![Phone destination picker](phone-picker.png)
![Supplied host component fixture](phone-host-slot.png)

Passed: both TypeScript configurations; 34 scoped route/resource UI tests;
compatibility compilation and registration for 0.11.1 and 0.11.2; hygiene.
The prior broad-suite memory failures documented in PR #24 are outside this
client correction. This PR uses scoped checks and does not claim a full-suite
pass. Real iOS/Android and live patched-app behavior were not tested here.
