/** Shared by the page sections and the terminal, so the two cannot drift apart. */

export type TimelineItem = { title: string; subtitle?: string; description?: string };

export const timeline: TimelineItem[] = [
  {
    title: "Applied Intuition",
    subtitle: "Simulation / Autonomy",
    description: "Vehicle and Maritime simulation for autonomous systems. AI/ML local deployments.",
  },
  {
    title: "Amazon",
    subtitle: "AWS RoboMaker / AWS Simulation Technology / AWS HPC",
    description: "Worked on large-scale simulation systems.",
  },
  {
    title: "Masters",
    subtitle: "University of Michigan",
    description: "M.S.E in Computer Science.",
  },
  {
    title: "Research",
    subtitle: "Honda Research Institute",
    description: "Navigable plane detection for autonomous micro-mobility.",
  },
  {
    title: "Research",
    subtitle: "University of Michigan",
    description: "Monte Carlo percolation simulations under Robert M. Ziff.",
  },
  {
    title: "Undergrad",
    subtitle: "University of Michigan",
    description: "B.S.E in Computer Science, Minor in Business and Multidisciplinary Design.",
  },
];

export type Project = { title: string; href: string; live?: string; technologies: string[]; bullets: string[] };

export const projects: Project[] = [
  {
    title: "BudgetLens",
    href: "https://github.com/cbangera2/BudgetLens",
    live: "https://budgetlens.cbangera.com/",
    technologies: ["TypeScript", "React", "Vite", "Tauri", "Tailwind CSS"],
    bullets: [
      "Explores spending, net worth and investments without your data leaving your device",
      "Tracks budgets, subscriptions and what each trip cost, in the browser or as a desktop app",
    ],
  },
  {
    title: "Credit Karma Extractor",
    href: "https://github.com/cbangera2/CreditKarmaExtractor",
    technologies: ["JavaScript", "Chrome Extensions"],
    bullets: [
      "Exports your full Credit Karma transaction and net worth history",
      "Saves CSVs, or one file that opens straight in BudgetLens",
    ],
  },
  {
    title: "NovelCompass",
    href: "https://github.com/cbangera2/NovelCompass",
    live: "https://novelcompass.cbangera.com/",
    technologies: ["Python", "FastAPI", "SQLite", "React", "TypeScript", "Vite"],
    bullets: [
      "Finds translated novels through shared tags, reader recommendations and curated lists",
      "Imports your Novel Updates profile privately",
    ],
  },
  {
    title: "Compensation Calculator",
    href: "https://github.com/cbangera2/compensation-calculator",
    live: "https://compensation-calculator.cbangera.com/",
    technologies: ["TypeScript", "React", "Next.js", "Tailwind CSS"],
    bullets: [
      "Compares job offers over time, including equity vesting, raises and cost of living",
      "Keeps your numbers in your browser",
    ],
  },
  {
    title: "Staylens",
    href: "https://github.com/cbangera2/staylenshotelsearch",
    technologies: ["TypeScript", "React", "TanStack Start", "MapLibre", "Playwright"],
    bullets: [
      "Re-ranks Hopper hotel results by review confidence, total price and itinerary fit",
      "Maps hotels against the places you plan to visit",
    ],
  },
  {
    title: "robinhood-mcp-cli",
    href: "https://github.com/cbangera2/robinhood-mcp-cli",
    technologies: ["Python", "MCP"],
    bullets: [
      "Puts every tool on Robinhood's Trading MCP server behind a command line",
      "Covers market data, watchlists, orders and P&L",
    ],
  },
];
