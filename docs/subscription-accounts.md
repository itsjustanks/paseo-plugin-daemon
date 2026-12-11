# Subscription accounts

Open **Tools → Accounts** on the host that runs the chat. Account capacity reads
Paseo’s native usage reports. Expand the list for additional accounts or refresh
to read the host’s current snapshot. Unknown windows stay unlabelled as to capacity.

**Enable built-in accounts**, then reload Superpowers from Paseo’s plugin settings.
Open **Provider accounts** to sign in, review quota windows and choose defaults.
Use the composer’s Account control or `/account <name>` to pin a chat. Use
`/account default` to follow the host default. **Switching preferences** controls
automatic switching, continuing after a limit and usage-balanced placement.
Codex continuity depends on the provider’s session storage and your switching
preferences. Review the destination chat when the account control offers a handoff.

The account engine and UI ship with Superpowers from Kapybara’s MIT-licensed
[ZeroSub package](https://github.com/kapybara-org/zerosub). Runtime services use
Paseo and the provider CLIs. The host keeps its account registry, usage readings,
and provider credential homes in their existing locations.

## Switching an existing host

Standalone ZeroSub retains ownership while enabled. Finish any account moves or
sign-ins, disable standalone ZeroSub in Paseo, then enable built-in accounts and
reload Superpowers. On first activation Superpowers seeds its switching preferences
from the standard ZeroSub installation. Automatic reset spending, ChatGPT credits
and paid API fallback start off in the seeded settings. A custom installation ID
keeps its preferences separately. Existing Superpowers preferences take precedence.

To switch back, turn off built-in accounts, reload Superpowers and enable standalone
ZeroSub. Registry and account homes stay available. AI Router’s **Allow paid Vercel
fallback** remains a separate per-chat control.
