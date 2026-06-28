export type Bindings = {
  KV: KVNamespace;

  DISCORD_PUBLIC_KEY: string;
  DISCORD_APPLICATION_ID: string;
  DISCORD_BOT_TOKEN: string;
  DISCORD_OAUTH_REDIRECT_URI: string;
  DISCORD_API_BASE?: string;
  DISCORD_WIDGET_API_BASE?: string;
  DISCORD_WIDGET_IDENTITY_ID?: string;

  WIDGET_USERNAME?: string;
  DISABLED_WIDGET_FIELDS?: string;

  LINEAR_API_KEY: string;
  LINEAR_PROJECT_ID: string;
  LINEAR_PROJECT_NAME?: string;
  LINEAR_PROJECT_ASSET?: string;
  LINEAR_PROGRESS_CACHE_SECONDS?: string;

  ALLOWED_DISCORD_USER_IDS?: string;
};

export type DiscordUser = {
  id: string;
  username?: string;
  global_name?: string | null;
};

export type DiscordInteraction = {
  id: string;
  application_id: string;
  type: number;
  token: string;
  guild_id?: string;
  channel_id?: string;
  context?: number;
  user?: DiscordUser;
  member?: {
    user?: DiscordUser;
    permissions?: string;
  };
  data?: {
    id?: string;
    name?: string;
    type?: number;
    options?: DiscordInteractionOption[];
    custom_id?: string;
    component_type?: number;
  };
};

export type DiscordInteractionOption = {
  name: string;
  type: number;
  value?: string | number | boolean;
  options?: DiscordInteractionOption[];
};

export type ProgressSnapshot = {
  projectId: string;
  projectName: string;
  projectProgressName: string;
  projectAsset?: string;
  current: number;
  max: number;
  percent: number;
  updatedAt: string;
};

export type OAuthState = {
  discordUserId: string;
  createdAt: string;
};
