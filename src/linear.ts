import type { Bindings, ProgressSnapshot } from "./types";

type LinearIssue = {
  id: string;
  identifier: string;
  archivedAt: string | null;
  state: {
    id: string;
    name: string;
    type: string;
  };
};

type LinearIssuesResponse = {
  data?: {
    issues: {
      nodes: LinearIssue[];
      pageInfo: {
        hasNextPage: boolean;
        endCursor: string | null;
      };
    };
  };
  errors?: Array<{ message: string }>;
};

const PROJECT_ISSUES_QUERY = `
  query ProjectIssues($projectId: ID!, $after: String) {
    issues(
      first: 100
      after: $after
      filter: {
        project: {
          id: { eq: $projectId }
        }
      }
    ) {
      nodes {
        id
        identifier
        archivedAt
        state {
          id
          name
          type
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

function getCacheSeconds(env: Bindings): number {
  const parsed = Number(env.LINEAR_PROGRESS_CACHE_SECONDS ?? "300");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 300;
}

export async function getProgress(
  env: Bindings,
  options?: { force?: boolean },
): Promise<ProgressSnapshot> {
  const cacheKey = `linear-progress:${env.LINEAR_PROJECT_ID}`;

  if (!options?.force) {
    const cached = await env.KV.get<ProgressSnapshot>(cacheKey, "json");

    if (cached) {
      return cached;
    }
  }

  const issues = await fetchProjectIssues(env);

  const activeIssues = issues.filter((issue) => {
    const stateType = issue.state.type.toLowerCase();

    return (
      !issue.archivedAt && stateType !== "canceled" && stateType !== "duplicate"
    );
  });

  const completedIssues = activeIssues.filter((issue) => {
    return issue.state.type.toLowerCase() === "completed";
  });

  const percent =
    activeIssues.length === 0
      ? 0
      : Math.round((completedIssues.length / activeIssues.length) * 1000) / 10;

  const snapshot: ProgressSnapshot = {
    projectId: env.LINEAR_PROJECT_ID,
    projectName: env.LINEAR_PROJECT_NAME ?? "Cleo",
    projectAsset: env.LINEAR_PROJECT_ASSET,
    projectProgressName: `${env.LINEAR_PROJECT_NAME ?? "Cleo"} development`,
    current: completedIssues.length,
    max: activeIssues.length,
    percent,
    updatedAt: new Date().toISOString(),
  };

  await env.KV.put(cacheKey, JSON.stringify(snapshot), {
    expirationTtl: getCacheSeconds(env),
  });

  return snapshot;
}

async function fetchProjectIssues(env: Bindings): Promise<LinearIssue[]> {
  const issues: LinearIssue[] = [];
  let after: string | null = null;

  do {
    const response: Response = await fetch("https://api.linear.app/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: env.LINEAR_API_KEY,
      },
      body: JSON.stringify({
        query: PROJECT_ISSUES_QUERY,
        variables: {
          projectId: env.LINEAR_PROJECT_ID,
          after,
        },
      }),
    });

    const json = (await response.json()) as LinearIssuesResponse;

    if (!response.ok || json.errors?.length) {
      const errorMessage =
        json.errors
          ?.map((error: { message: string }) => error.message)
          .join("; ") ?? response.statusText;

      throw new Error(
        `Linear query failed: ${response.status} ${errorMessage}`,
      );
    }

    type LinearIssuesPage = NonNullable<LinearIssuesResponse["data"]>["issues"];

    const page: LinearIssuesPage | undefined = json.data?.issues;

    if (!page) {
      throw new Error("Linear response did not include issues.");
    }

    issues.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);

  return issues;
}
