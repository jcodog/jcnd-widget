import { Hono } from "hono";
import { verifyKey } from "discord-interactions";
import {
  InteractionResponseType,
  InteractionType,
  buildAuthorizeUrl,
  getCurrentDiscordAuthorization,
  getInteractionUser,
  getSubcommandName,
  interactionMessage,
  isAllowedUser,
  jsonResponse,
  setupComponents,
} from "./discord";
import { getProgress } from "./linear";
import { updateDiscordWidgetProfile } from "./widget";
import type { Bindings, DiscordInteraction, OAuthState } from "./types";

type HonoEnv = {
  Bindings: Bindings;
};

const app = new Hono<HonoEnv>();

function randomState(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);

  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyDiscordRequest(c: {
  req: {
    header: (name: string) => string | undefined;
    raw: Request;
  };
  env: Bindings;
}): Promise<boolean> {
  const signature = c.req.header("x-signature-ed25519");
  const timestamp = c.req.header("x-signature-timestamp");

  if (!signature || !timestamp) {
    return false;
  }

  const body = await c.req.raw.clone().arrayBuffer();

  return verifyKey(body, signature, timestamp, c.env.DISCORD_PUBLIC_KEY);
}

async function saveOAuthState(
  env: Bindings,
  discordUserId: string,
): Promise<string> {
  const state = randomState();

  const payload: OAuthState = {
    discordUserId,
    createdAt: new Date().toISOString(),
  };

  await env.KV.put(`oauth-state:${state}`, JSON.stringify(payload), {
    expirationTtl: 600,
  });

  return state;
}

async function handleSetup(
  env: Bindings,
  interaction: DiscordInteraction,
): Promise<Response> {
  const user = getInteractionUser(interaction);

  if (!user) {
    return jsonResponse(
      interactionMessage(
        "I could not resolve your Discord user for this command.",
      ),
    );
  }

  if (!isAllowedUser(env, user.id)) {
    return jsonResponse(
      interactionMessage(
        "This widget app is currently limited to approved Discord user IDs.",
      ),
    );
  }

  const state = await saveOAuthState(env, user.id);
  const authorizeUrl = buildAuthorizeUrl(env, state);

  return jsonResponse(
    interactionMessage(
      [
        "Authorize this app so Discord allows your progress widget to be updated.",
        "",
        "After the browser page says authorized, close it and run `/widget refresh`.",
        "",
        "-# This app does not permanently store your OAuth token. The refresh PATCH uses the bot token after you authorize the app.",
      ].join("\n"),
      setupComponents(authorizeUrl),
    ),
  );
}

async function handleRefresh(
  env: Bindings,
  interaction: DiscordInteraction,
): Promise<Response> {
  const user = getInteractionUser(interaction);

  if (!user) {
    return jsonResponse(
      interactionMessage(
        "I could not resolve your Discord user for this command.",
      ),
    );
  }

  if (!isAllowedUser(env, user.id)) {
    return jsonResponse(
      interactionMessage(
        "This widget app is currently limited to approved Discord user IDs.",
      ),
    );
  }

  try {
    const progress = await getProgress(env, { force: true });

    await updateDiscordWidgetProfile({
      env,
      discordUserId: user.id,
      progress,
    });

    return jsonResponse(
      interactionMessage(
        `Widget refreshed from Linear: \`${progress.current}/${progress.max}\` (${progress.percent}%).`,
      ),
    );
  } catch (error) {
    return jsonResponse(
      interactionMessage(
        `Widget refresh failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      ),
    );
  }
}

app.post("/interactions", async (c) => {
  const isValid = await verifyDiscordRequest(c);

  if (!isValid) {
    return new Response("Bad request signature.", { status: 401 });
  }

  const interaction = await c.req.json<DiscordInteraction>();

  if (interaction.type === InteractionType.PING) {
    return jsonResponse({
      type: InteractionResponseType.PONG,
    });
  }

  if (interaction.type === InteractionType.APPLICATION_COMMAND) {
    const commandName = interaction.data?.name?.toLowerCase();

    if (commandName !== "widget") {
      return jsonResponse(interactionMessage("Unknown command."));
    }

    const subcommand = getSubcommandName(interaction);

    if (subcommand === "setup") {
      return handleSetup(c.env, interaction);
    }

    if (subcommand === "refresh") {
      return handleRefresh(c.env, interaction);
    }

    return jsonResponse(interactionMessage("Unknown widget subcommand."));
  }

  if (interaction.type === InteractionType.MESSAGE_COMPONENT) {
    if (interaction.data?.custom_id === "widget:refresh") {
      return handleRefresh(c.env, interaction);
    }

    return jsonResponse(interactionMessage("Unknown widget action."));
  }

  return jsonResponse(interactionMessage("Unsupported interaction type."));
});

app.get("/oauth/callback", (c) => {
  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Widget Authorized</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      :root {
        color-scheme: dark;
      }

      body {
        min-height: 100vh;
        margin: 0;
        display: grid;
        place-items: center;
        background: #05070a;
        color: #e6ffff;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }

      main {
        width: min(680px, calc(100vw - 48px));
        padding: 28px;
        border: 1px solid rgba(51, 254, 222, 0.35);
        border-radius: 20px;
        background: rgba(255, 255, 255, 0.04);
        box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
      }

      h1 {
        margin-top: 0;
      }

      code {
        color: #33fede;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Cleo progress widget</h1>
      <p id="status">Finishing authorization...</p>
    </main>

    <script>
      const statusElement = document.getElementById("status");

      async function run() {
        const params = new URLSearchParams(window.location.hash.slice(1));
        const accessToken = params.get("access_token");
        const state = params.get("state");

        if (!accessToken || !state) {
          statusElement.textContent = "Missing access token or state from Discord.";
          return;
        }

        const response = await fetch("/oauth/callback/token", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            accessToken,
            state
          })
        });

        const body = await response.json();

        if (!response.ok) {
          statusElement.textContent = body.error || "Authorization failed.";
          return;
        }

        statusElement.innerHTML =
          "Authorized. You can close this tab and run <code>/widget refresh</code> in Discord.";
      }

      run().catch((error) => {
        statusElement.textContent = error instanceof Error ? error.message : String(error);
      });
    </script>
  </body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
    },
  });
});

app.post("/oauth/callback/token", async (c) => {
  const body = await c.req.json<{
    accessToken?: string;
    state?: string;
  }>();

  if (!body.accessToken || !body.state) {
    return c.json({ error: "Missing access token or state." }, 400);
  }

  const stateKey = `oauth-state:${body.state}`;
  const state = await c.env.KV.get<OAuthState>(stateKey, "json");

  if (!state) {
    return c.json(
      { error: "Authorization state expired. Run /widget setup again." },
      400,
    );
  }

  if (!isAllowedUser(c.env, state.discordUserId)) {
    return c.json(
      { error: "This Discord user is not allowed to manage this widget." },
      403,
    );
  }

  const authorization = await getCurrentDiscordAuthorization(
    c.env,
    body.accessToken,
  );

  if (authorization.user?.id && authorization.user.id !== state.discordUserId) {
    return c.json(
      { error: "Authorized Discord user did not match setup user." },
      403,
    );
  }

  if (!authorization.scopes.includes("sdk.social_layer")) {
    return c.json(
      { error: "Missing sdk.social_layer scope. Run /widget setup again." },
      400,
    );
  }

  await c.env.KV.delete(stateKey);

  return c.json({
    ok: true,
    message: "Authorized. Close this tab and run /widget refresh in Discord.",
  });
});

app.get("/api/progress", async (c) => {
  const progress = await getProgress(c.env, {
    force: c.req.query("force") === "true",
  });

  return c.json(progress);
});

export default app;
