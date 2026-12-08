# Host sweep: project Explorer

Synthetic fixture reviewed in the Mac mini Ego browser on 2026-12-08. No project
or live host preferences were changed. The self-contained bundle was opened as a
task-specific temporary file, without starting a dev server or installing anything.

- Desktop: full Projects wrapper and sections, expanded client folder, file sizes,
  two file tabs, new file created inside client and automatically editing. Native
  desktop capture was 1710 × 847; measured Projects width 1678 (available width
  minus the fixture's outer gutters), rather than the old 1028px cap.
- Mobile tree/editor: 390 × 844 viewport, existing tabs and expanded tree preserved
  through Back. This is a mobile browser viewport, not native iOS validation.
- The fixture exercises the public form and client workflow using in-memory RPCs;
  real creation and confinement are separately covered in disposable server tests.
- Native file tree calls are tested against the public layout contract. The current
  compiler SDK/fixture lacks the runtime hook; no live native routing pass is claimed.

Guarded validation: 34 tests across project-browser, project-create-file,
project-folder-form, project-explorer and project-native-files. Guarded repository
TypeScript check passed. Parent owns combined release checks.

Source/registration/retirement notes: ../../client/explorer/host-sweep.md.
Older screenshots in evidence/explorer belong to the earlier Explorer iteration.
