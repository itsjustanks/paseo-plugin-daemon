# Paseo Enhancements sidebar

Tools keeps its name and `daemon-link` installation ID. Open Tools → More →
Paseo Enhancements to configure its navigation. No second plugin is installed.

## Usable scope

The shared Tools frame now shows Overview, Host and Workspaces by default, plus
its active destination and one three-dot More control. Desktop uses the existing
sidebar rail; compact layouts wrap the visible destinations above the content.
Every tucked destination remains in a vertically scrollable dialog. All ten
Tools destinations can be tucked or restored independently, including this tab.
The active destination remains visible even when tucked. Existing screen params,
legacy aliases, feature screens and commands continue using the same navigation.

Preferences persist per browser origin in localStorage. Storage denial and native
clients retain preferences only in the loaded plugin session. They do not sync
across devices, browser tabs or hosts. Reset restores the defaults above.

## Host contract and defaults

Inspected the installed `@getpaseo/plugin` 0.11.1 declarations in
`dist/client/contracts.d.ts`: PluginClientContext exposes addSidebarItem,
addSidebarHeaderItem and addSidebarFooterItem, but no global navigation inventory,
visibility setter or sidebar replacement contribution. SidebarRow is a renderer
for contributed rows, not control of built-in destinations. Compatibility checks
compile and register Tools against both 0.11.1 and 0.11.2.

The current [published plugin reference](https://paseo.sh/docs/plugins/reference)
and [sidebar view guide](https://paseo.sh/docs/plugins/sidebar-views) describe newer
sidebar view contributions. Those are absent from the installed supported SDK;
this feature does not silently require a newer host or patch host internals.
For full global overflow, Paseo needs a supported navigation contribution exposing
all built-in and plugin destinations with stable IDs, current selection and
activation callbacks, plus persisted visible/overflow ordering shared with the
mobile drawer. Replacing the workspace list alone is insufficient to control
header/footer destinations. A future SDK upgrade needs separate validation.

Inspected BB's installed SidebarVisibilityCustomize and SidebarFooterCustomize
bundles: visibility is configurable and footer customization distinguishes a
More menu. This informed the visible/tucked controls. Tools' existing desktop
rail, compact navigation and task order informed the three default destinations.
Paseo's own Settings → Sidebar remains the owner of global row visibility.

## Actual UI checks

Used the isolated Vite fixture preview on port 43207, with the real Tools frame
and React Native Web Modal. All RPCs and hosts are synthetic. Used the enrolled
Mac mini Ego browser through a private tunnel; no live plugin was installed,
reloaded or changed. The parent was notified before any implementation.

At 390 × 844 and 1440 × 844:

- Toggled each of the ten available destinations off and back on.
- Tucked Overview, reloaded, and checked the saved switch state.
- Restored defaults, opened More using Space (Enter also checked separately).
- Tabbed twelve times and verified focus remained inside the dialog.
- Dismissed with Escape and verified focus returned to More.
- Dismissed by tapping the backdrop; Close also returns focus to More.
- Selected tucked Help and checked selected state and visible navigation.
- Verified the document had no horizontal overflow.

At 320 × 568 in light mode, tucked all destinations, scrolled the menu to its
last destination and selected Paseo Enhancements successfully, with no horizontal
overflow. Dark desktop and phone captures are committed here:

![Phone More menu](phone-more.png)
![Desktop More menu](desktop-more.png)

Native iOS/Android devices were not tested. The implementation uses the supported
React Native Modal and ScrollView; actual device and screen-reader behavior still
needs validation. These captures prove the fixture UI, not a live Paseo install.

## Project checks

- Typecheck: passed (both project configurations).
- Hygiene: passed.
- Compatibility: passed for Paseo 0.11.1 and 0.11.2; no live daemon modified.
- Scoped navigation/preferences/resource UI suite: 34 tests passed.
- Full suite: 3111 passed, 6 skipped, 5 failed before updating the navigation
  test's React Native mock for Modal. That navigation test now passes in the
  scoped suite. The other four failures are in memories notes, review020b,
  scope060 and write. Each reproduced on untouched baseline 43d69dd in a
  separate checkout with identical dependencies. Full suite is not green.

The first broad run also saw intermittent memory backup/order failures. No
memory implementation or test expectations were changed to accommodate them.
