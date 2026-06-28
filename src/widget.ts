import type { Bindings, ProgressSnapshot } from "./types";

type DynamicWidgetField =
  | {
      type: 1;
      name: string;
      value: string;
    }
  | {
      type: 2;
      name: string;
      value: number;
    }
  | {
      type: 3;
      name: string;
      value: {
        url: string;
      };
    };

function disabledFields(env: Bindings): Set<string> {
  return new Set(
    (env.DISABLED_WIDGET_FIELDS ?? "")
      .split(",")
      .map((field) => field.trim())
      .filter(Boolean),
  );
}

function compactDynamicFields(
  env: Bindings,
  fields: DynamicWidgetField[],
): DynamicWidgetField[] {
  const disabled = disabledFields(env);
  return fields.filter((field) => !disabled.has(field.name));
}

export function buildWidgetDynamicFields(
  env: Bindings,
  progress: ProgressSnapshot,
): DynamicWidgetField[] {
  const updatedAt = new Date(progress.updatedAt);

  const updatedAtLabel = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/London",
  }).format(updatedAt);

  const fields: DynamicWidgetField[] = [
    {
      type: 2,
      name: "projectProgressCurrent",
      value: progress.current,
    },
    {
      type: 2,
      name: "projectProgressMax",
      value: progress.max,
    },
    {
      type: 1,
      name: "projectProgressLabel",
      value: `${progress.current}/${progress.max}`,
    },
    {
      type: 1,
      name: "projectProgressPercent",
      value: `${progress.percent}%`,
    },
    {
      type: 1,
      name: "projectName",
      value: progress.projectName,
    },
    {
      type: 1,
      name: "projectProgressName",
      value: progress.projectProgressName,
    },
  ];

  if (progress.projectAsset !== undefined) {
    fields.push({
      type: 3,
      name: "projectAsset",
      value: {
        url: progress.projectAsset,
      },
    });
  }

  fields.push({
    type: 1,
    name: "lastUpdated",
    value: updatedAtLabel,
  });

  return compactDynamicFields(env, fields);
}

export async function updateDiscordWidgetProfile(params: {
  env: Bindings;
  discordUserId: string;
  progress: ProgressSnapshot;
}): Promise<void> {
  const { env, discordUserId, progress } = params;

  const apiBase = env.DISCORD_WIDGET_API_BASE ?? "https://discord.com/api/v9";
  const identityId = env.DISCORD_WIDGET_IDENTITY_ID ?? "0";

  const url =
    `${apiBase}/applications/${env.DISCORD_APPLICATION_ID}` +
    `/users/${discordUserId}` +
    `/identities/${identityId}` +
    `/profile`;

  const payload = {
    username: env.WIDGET_USERNAME ?? progress.projectName,
    data: {
      dynamic: buildWidgetDynamicFields(env, progress),
    },
  };

  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Discord widget PATCH failed: ${response.status} ${text}`);
  }
}
