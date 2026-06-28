export const COMMANDS = [
  {
    name: "widget",
    description: "Manage the Cleo development progress widget",
    type: 1,
    integration_types: [1],
    contexts: [1, 2],
    options: [
      {
        type: 1,
        name: "setup",
        description: "Authorize the app for your Discord profile widget",
      },
      {
        type: 1,
        name: "refresh",
        description: "Refresh the widget using the latest Linear progress",
      },
    ],
  },
] as const;
