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
