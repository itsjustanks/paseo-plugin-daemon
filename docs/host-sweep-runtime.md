# Agent instructions and composer predictions

**Tools → Agent instructions** shows the host's appended instructions and any replacement default.
Leave the replacement blank to keep the provider's default. Edit appended instructions to apply a common policy.
Paseo composes the host policy when it launches an agent. Saved edits check the latest host text before writing.

**Check instruction setup** reads the native configuration and reports the character and profile counts.
To verify composition against an installed daemon, supply the client distribution and server agent directory:

```sh
node scripts/runtime/instruction-readback.mjs "$CLIENT_DIST" "$SERVER_AGENT_DIR" ws://127.0.0.1:6767/ws
```

The readback prints counts and whether the policy reaches the native composition function.
Agent profiles open through Paseo's native host picker. Select the host, then **Agent profiles**.

**Tools → Settings → Composer predictions** uses the stock Prompt Suggestions generator.
Automatic mode inserts an available suggestion into the focused empty composer. The draft remains editable.
Setup checks report generation dependencies separately from insertion mode.

## Worker profiles

Choose **Set up worker profiles** in the setup guide or **Tools → Agent instructions**.
Superpowers reads the selected host's native model catalog. It creates up to three profiles for
bounded research, implementation and independent review. The presets prefer Haiku, Sol and Sonnet,
respectively. If only one provider is ready, compatible roles can share a preset. The initial preset
uses economical families. Repeating setup can upgrade a managed model within its family. Custom names,
notes and
manual model changes are preserved. Deleting a profile keeps it deleted until you request setup again.

Choose **Enable specialist profiles** to use medium effort for research and high effort for the other roles.
Sol handles everyday implementation. Astra handles consequential review, research synthesis and difficult builds.
Fable handles orchestration and design. A Fable coordinator can delegate to the other profiles directly.
The catalog must advertise the model and reasoning level. Setup selects the newest version within each supported
family. On a host without Astra, Review can use Sonnet or Sol. Without Fable, the design preset is omitted.
Future refreshes remember this choice in the specialist section of the host prompt. Setup preserves manual
model and effort choices and upgrades existing managed roles in place.

Setup also appends delegation guidance to the native host prompt. With Paseo's orchestration tools
enabled, a coordinator can read the available profiles and pass explicit settings when it creates a
worker. This applies on subsequent launches. The parent keeps the model you selected. Use the host's
native **Agent profiles** editor to customize any preset.

Context limits are provider launch settings. A host owner can configure Codex with
`-c model_context_window=256000` and Claude Code with `CLAUDE_CODE_AUTO_COMPACT_WINDOW=256000`.
The Claude setting controls when history is compacted. The advertised model capacity can still be 1M.
Profile setup leaves host-wide context limits under the owner's control.
