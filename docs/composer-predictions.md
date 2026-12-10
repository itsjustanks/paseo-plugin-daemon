# Composer predictions

Open **Tools → Settings → Composer predictions** to choose a mode for this host.
Paseo’s plugin settings screen opens the same editor. Prompt Suggestions supplies the predictions.

- **Automatic** fills the editable composer when you open an existing chat with an available prediction.
- **Manual** is the default on a new installation. Tap a prediction to insert it.
- **Off** disables Superpowers’ insertion.

Before inserting, Superpowers uses Paseo’s public composer selectors to check the focused chat and read its current
text. It sets the text only when the focused handle matches the selected agent and the prompt is empty.
Attachments stay in place. The suggested text is editable and submission stays under your control.

Editing or clearing the draft dismisses that prediction. Dismissal survives switching tabs during the plugin
session. A full client or plugin reload resets dismissal history. On older clients without scoped composer access,
Prompt Suggestions retains its own copy action. The installed Prompt Suggestions plugin controls its own
timeline display and has no independent visibility setting.

Use **Prediction troubleshooting → Check** to inspect this host's Prompt Suggestions status,
Claude CLI availability and this client's scoped composer support. The check starts no model request.
CLI availability does not verify sign-in or model access. Open native host settings, select the host,
then **Plugins → Prompt Suggestions** to configure the generator's model and provider filter.
Superpowers' mode controls insertion only; turning it off does not disable the generator.
