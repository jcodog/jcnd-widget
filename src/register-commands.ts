import { COMMANDS } from "./commands";

const applicationId = process.env.DISCORD_APPLICATION_ID;
const botToken = process.env.DISCORD_BOT_TOKEN;
const apiBase = process.env.DISCORD_API_BASE ?? "https://discord.com/api/v10";

if (!applicationId) {
  throw new Error("Missing DISCORD_APPLICATION_ID.");
}

if (!botToken) {
  throw new Error("Missing DISCORD_BOT_TOKEN.");
}

const response = await fetch(
  `${apiBase}/applications/${applicationId}/commands`,
  {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${botToken}`,
    },
    body: JSON.stringify(COMMANDS),
  },
);

const text = await response.text();

if (!response.ok) {
  console.error(text);
  throw new Error(`Failed to register commands: ${response.status}`);
}

console.log("Registered commands:");
console.log(text);
