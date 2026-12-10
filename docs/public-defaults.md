# Public defaults and host-owned preferences

Superpowers is a general-purpose Paseo plugin. Installing it does not select a personal model,
coordinator, organization, project, machine account or browser route. Host configuration and explicit
user choices remain authoritative. Public examples use synthetic projects and connector names.
Copyright notices, upstream authors, repository links and published protocol identifiers retain attribution.

## What ships

| Area | Public contents and behavior |
| --- | --- |
| Agent instructions | Blank replacement default. Existing profile prompts and deliberate empty prompts win. |
| Reply drafts | Manual acceptance on clean activation; saved automatic/manual/off choices are retained. |
| Worker presets | Setup code and model-family templates; registration alone does not run setup. |
| Resource guidance | Shared-computer workflow text and an off-by-default host setting. |
| Skill matching | Public metadata reader, lexical ranking, preview UI and bounded composer insertion. |
| Skill catalog | Pinned public source metadata; downloads require an explicit preview and confirmation. |
| Private skill imports | Host-local discovery and single-skill import code; no private skill bodies. |
| Machines | Registration, pairing, permissions and checkout code; no preconfigured personal destinations. |

The bundled `skills/` directory contains exactly these public guides:

- `tools-chat-page`
- `tools-disk-review`
- `tools-memory-pressure`
- `tools-modal-worker`
- `tools-plugin-author`
- `tools-skill-creator`
- `visual-design-review`

These files are shipped documentation. They do not bulk-install a provider skill library or change a
host's model selection. The Add a skill UI offers selected guides through pinned public GitHub previews.
The curated third-party catalog records publisher, license, commit and folder tree for each entry.
For example, you can preview Matt Pocock’s **Test-driven development** or **Review against standards
and spec** individually. The full collection is available from the upstream repository.

## What requires opt-in

**Tools → Agent instructions** offers worker setup. Standard templates prefer Haiku, Sol and Sonnet;
specialist templates additionally prefer Astra and Fable and higher supported effort. These are optional
presets, not clean-install defaults or universal recommendations. Only advertised host models and effort
levels are eligible. Setup can refresh untouched managed profiles and adds missing guidance blocks.
Owner-edited profiles and every existing host prompt block are preserved. No model catalog is invented,
no parent is replaced, and no profile setup runs on activation. Edit profiles in native host settings.

**Enable resource guidance**, on the same page, opts into capacity checks, service reuse and bounded
concurrency instructions on future launches. It is disabled by default and adds nothing when settings
cannot be read. Disabling it does not erase saved prompts or rewrite already-open sessions.

Suggested replies use manual acceptance until a host saves a different mode under **Composer predictions**.
An upgrade preserves saved Automatic, Manual and Off settings.

Manual skill matching is disabled by default. Enable it under **Tools Settings → Skill matching**,
request a preview, review the matches and explicitly apply references to the focused draft. The public
matcher supports Matt-style discover, read and invoke workflows without bundling Matt's or a host's
private skill collection. Ranking is lexical, not semantic or model-assisted. Automatic per-message
matching is unavailable in the supported Paseo hook contract. See [runtime limits](skill-matching.md).

## What stays private

Host prompts, provider configuration, profiles, accounts, pairing grants, machine registrations and
selected private skill contents belong in host data. There is no shipped personal inventory snapshot.
Private BB skills can be offered from `~/.bb/skills` or `~/.local/share/paseo-tools/bb-library` on the
selected host. The UI lists names; preview reads only the selected skill. An accepted import is copied
into `$PASEO_HOME/plugin-data/paseo-memories/library/skills`, with `~/.paseo` as the default Paseo home.
It does not replace the source BB library or register a provider-wide folder.

A session-open hint points to an existing private Tools library without listing its skills. Imported
skills retain their own invocation rules. Provider-native catalogs remain provider-owned. Public
matching may read eligible installed metadata, but private instructions are not copied into this repo.
No activation migration resets existing owners' prompts, profiles, accounts or machine routes.

## Add only the skills needed for a task

1. Choose the target host and open **Skills → Add a skill**. Search the host's BB names, the curated
   catalog, or skills.sh. For a repository source, paste the exact skill folder link into GitHub preview.
2. Preview one relevant skill. Review the source, license, files, scripts and installation targets.
   Confirm only the skill you need; keep private organization instructions in the host library.
3. Start a normal new session when its provider requires discovery at launch. Invoke the skill explicitly,
   or enable manual matching, preview the current task and apply only useful references. Matching inserts
   names and paths, never skill bodies, and leaves the draft available for review before sending.
4. Review Skills usage periodically. Disable unused user-owned provider skills where appropriate.
   Do not edit managed catalogs or another owner's registrations to shorten your own task context.
