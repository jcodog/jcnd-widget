import type { Bindings, DiscordInteraction, DiscordUser } from "./types";

export const InteractionType = {
  PING: 1,
  APPLICATION_COMMAND: 2,
  MESSAGE_COMPONENT: 3,
} as const;

export const InteractionResponseType = {
  PONG: 1,
  CHANNEL_MESSAGE_WITH_SOURCE: 4,
} as const;

export const MessageFlags = {
  EPHEMERAL: 1 << 6,
} as const;

export function getInteractionUser(
  interaction: DiscordInteraction,
): DiscordUser | null {
  return interaction.user ?? interaction.member?.user ?? null;
}

export function getSubcommandName(
  interaction: DiscordInteraction,
): string | null {
  return interaction.data?.options?.[0]?.name ?? null;
}

export function isAllowedUser(env: Bindings, userId: string): boolean {
  const raw = env.ALLOWED_DISCORD_USER_IDS?.trim();

  if (!raw) {
    return false;
  }

  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(userId);
}

export function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

export function interactionMessage(content: string, components?: unknown[]) {
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      content,
      flags: MessageFlags.EPHEMERAL,
      components,
    },
  };
}

export function buildAuthorizeUrl(env: Bindings, state: string): string {
  const url = new URL("https://discord.com/oauth2/authorize");

  url.searchParams.set("client_id", env.DISCORD_APPLICATION_ID);
  url.searchParams.set("response_type", "token");
  url.searchParams.set("scope", "openid sdk.social_layer");
  url.searchParams.set("redirect_uri", env.DISCORD_OAUTH_REDIRECT_URI);
  url.searchParams.set("state", state);

  return url.toString();
}

export function setupComponents(authorizeUrl: string) {
  return [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 5,
          label: "Authorize",
          url: authorizeUrl,
        },
        {
          type: 2,
          style: 1,
          label: "Refresh Widget",
          custom_id: "widget:refresh",
        },
      ],
    },
  ];
}

export async function getCurrentDiscordAuthorization(
  env: Bindings,
  accessToken: string,
): Promise<{
  user?: DiscordUser;
  scopes: string[];
}> {
  const apiBase = env.DISCORD_API_BASE ?? "https://discord.com/api/v10";

  const response = await fetch(`${apiBase}/oauth2/@me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Discord OAuth lookup failed: ${response.status} ${text}`);
  }

  const json = await response.json<{
    user?: DiscordUser;
    scopes?: string[];
  }>();

  return {
    user: json.user,
    scopes: json.scopes ?? [],
  };
}
