# Subscription accounts

Open **Tools → Accounts** on the host running the chat. Expand the list to see
additional quota windows and reset times. **Refresh reports** rereads the host’s
native Paseo snapshot. An unavailable reading is displayed as unknown. This screen
works with the stock Paseo CLI and does not require an account manager or gateway.

## Native Claude and Codex

Choose the native provider and model in the composer. If you have installed
[ZeroSub](https://github.com/kapybara-org/zerosub), its account picker and
`/account` select the subscription for that chat. Tools links to its account
screen and preferences. Leave automatic reset redemption off to wait for the
normal reset or use another subscription.

ZeroSub’s per-account proxy forwards network traffic. Its custom API base URL is
a separate setting for compatible API-key accounts.

## Paid fallback for one chat

With the optional [AI Router](https://github.com/itsjustanks/paseo-plugin-ai-router)
configured, **Allow paid Vercel fallback** beside the model picker reopens that idle
chat on the host’s verified OmniRoute combo. The two subscription routes must
report exhaustion before the combo advances to Vercel. Only accounts enrolled in
OmniRoute participate. Installing this Accounts screen grants no chat permission
to use the gateway, changes no provider launcher and redeems no resets.
