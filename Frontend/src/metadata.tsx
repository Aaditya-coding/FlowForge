import { useEffect } from "react";
import { useLocation } from "react-router";

const metadata: Record<string, { title: string; description: string }> = {
  "/": {
    title: "FlowForge — Visual Workflow Automation",
    description: "Build, run, monitor, and improve visible workflows and AI agents with FlowForge.",
  },
  "/features": {
    title: "Features — FlowForge",
    description:
      "Explore FlowForge’s visual builder, event automation, reliability, AI agents, analytics, and templates.",
  },
  "/how-it-works": {
    title: "How It Works — FlowForge",
    description:
      "See how FlowForge turns a canvas into a validated, recorded, and observable workflow run.",
  },
  "/use-cases": {
    title: "Use Cases — FlowForge",
    description:
      "Browse honest example workflows for students, small teams, support desks, developers, and operations.",
  },
  "/pricing": {
    title: "Illustrative Pricing — FlowForge",
    description:
      "Review clearly labeled prototype pricing and roadmap-aligned FlowForge plan capabilities.",
  },
  "/docs": {
    title: "Documentation — FlowForge",
    description:
      "Learn FlowForge’s core concepts and find quick starts, tutorials, and API reference material.",
  },
  "/docs/quick-start": {
    title: "Quick Start — FlowForge Docs",
    description:
      "Build, validate, run, and inspect your first example FlowForge workflow in five steps.",
  },
  "/docs/tutorials": {
    title: "Tutorials — FlowForge Docs",
    description:
      "Follow example FlowForge tutorials for webhooks, schedules, retries, AI generation, and analytics.",
  },
  "/docs/api-reference": {
    title: "API Reference — FlowForge Docs",
    description:
      "Explore FlowForge’s clearly illustrative workflow, execution, webhook, schedule, and authentication endpoints.",
  },
  "/about": {
    title: "About sudo MakeUsWin — FlowForge",
    description:
      "Meet the student team building FlowForge and learn the principles and phased roadmap behind the project.",
  },
  "/blog": {
    title: "Notes from the Forge — FlowForge Blog",
    description:
      "Read honest FlowForge project drafts about product thinking, engineering, tutorials, and the hackathon build.",
  },
  "/contact": {
    title: "Contact — FlowForge",
    description:
      "Use the front-end contact demo to share a question, product idea, or feedback with sudo MakeUsWin.",
  },
  "/login": {
    title: "Sign In — FlowForge",
    description:
      "Open the FlowForge mock sign-in experience and continue to the prototype workspace.",
  },
  "/signup": {
    title: "Create an Account — FlowForge",
    description:
      "Try the FlowForge mock account creation experience and continue to the prototype workspace.",
  },
  "/app": {
    title: "Dashboard — FlowForge",
    description:
      "Monitor sample workflows, execution health, and operational signals in FlowForge.",
  },
  "/app/workflows": {
    title: "Workflows — FlowForge",
    description: "Browse and manage visible sample automations in the FlowForge workspace.",
  },
  "/app/workflows/new": {
    title: "New Workflow — FlowForge",
    description: "Create a new sample workflow and open it in the visual builder.",
  },
  "/app/executions": {
    title: "Executions — FlowForge",
    description: "Inspect sample workflow run history and recorded outcomes.",
  },
  "/app/templates": {
    title: "Templates — FlowForge",
    description: "Explore sample workflow patterns and reusable automation starting points.",
  },
  "/app/analytics": {
    title: "Analytics — FlowForge",
    description: "Review sample reliability, latency, and failure patterns across FlowForge.",
  },
  "/app/settings": {
    title: "Settings — FlowForge",
    description: "Manage front-end-only profile and notification preferences for FlowForge.",
  },
  "/legal": {
    title: "Legal — FlowForge",
    description: "Read the placeholder legal documents for the FlowForge hackathon prototype.",
  },
  "/legal/privacy": {
    title: "Privacy Policy — FlowForge",
    description:
      "Read FlowForge’s plain-English placeholder privacy policy for the hackathon prototype.",
  },
  "/legal/terms": {
    title: "Terms of Service — FlowForge",
    description: "Read FlowForge’s plain-English placeholder terms for the hackathon prototype.",
  },
};

function titleFromSlug(slug: string) {
  return slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function DocumentMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    let current = metadata[pathname];
    if (!current && pathname.startsWith("/blog/")) {
      const articleTitle = titleFromSlug(pathname.slice("/blog/".length));
      current = {
        title: `${articleTitle} — FlowForge Blog`,
        description: `Read “${articleTitle},” an honest project draft from the FlowForge hackathon build.`,
      };
    }
    if (!current && pathname.startsWith("/app/workflows/")) {
      current = {
        title: "Visual Workflow Builder — FlowForge",
        description: "Build, save, and run a sample automation on the FlowForge visual canvas.",
      };
    }
    if (!current && pathname.startsWith("/app/executions/")) {
      current = {
        title: "Execution Detail — FlowForge",
        description: "Trace the inputs, outputs, retries, and outcome of a sample FlowForge run.",
      };
    }
    current ??= {
      title: "Page Not Found — FlowForge",
      description:
        "This FlowForge route is not connected. Return home or browse the documentation.",
    };
    document.title = current.title;
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!description) {
      description = document.createElement("meta");
      description.name = "description";
      document.head.appendChild(description);
    }
    description.content = current.description;
    document.documentElement.lang = "en";
  }, [pathname]);
  return null;
}
