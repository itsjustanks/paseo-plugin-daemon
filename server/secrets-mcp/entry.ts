import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createSecretsMcp } from "./server";

const path = process.env.SUPERPOWERS_SECRETS_SOCKET;
if (!path) process.exitCode = 1;
else
  void createSecretsMcp(path)
    .connect(new StdioServerTransport())
    .catch(() => {
      process.exitCode = 1;
    });
