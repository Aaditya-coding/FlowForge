import { ArrowRight } from "lucide-react";
import { useParams } from "react-router";
import {
  Button,
  Card,
  CTABand,
  PageHeader,
  PhaseChip,
  Section,
  WorkflowMiniDiagram,
} from "./shared";

export function PlaceholderPage({
  title,
  eyebrow,
  subtitle,
}: {
  title: string;
  eyebrow: string;
  subtitle: string;
}) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} subtitle={subtitle} breadcrumb={title} />
      <Section labelledby="placeholder-heading">
        <div className="placeholder-grid">
          <Card>
            <PhaseChip phase={1} />
            <h2 id="placeholder-heading" className="display">
              A clear foundation is being forged.
            </h2>
            <p>
              This page is ready for its full story. For now, explore the product vision or read the
              documentation.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button to="/features">
                Explore FlowForge <ArrowRight size={15} />
              </Button>
              <Button to="/docs" variant="ghost">
                Read the docs
              </Button>
            </div>
          </Card>
          <Card className="diagram-card">
            <span className="sample-label-light">Example</span>
            <WorkflowMiniDiagram />
          </Card>
        </div>
      </Section>
      <CTABand />
    </>
  );
}

export function BlogPostPage() {
  const { slug = "post" } = useParams();
  const title = slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
  return (
    <PlaceholderPage
      eyebrow="Blog · Example article"
      title={title}
      subtitle="This article route is ready for future FlowForge stories and product notes."
    />
  );
}

export function NotFoundPage() {
  return (
    <>
      <PageHeader
        eyebrow="404 · Lost workflow"
        title="This node isn’t connected"
        subtitle="The route may have moved, or this step was never added to the graph."
      />
      <Section>
        <Card className="not-found-card">
          <span className="bolt not-found-bolt" aria-hidden="true">
            ϟ
          </span>
          <h2 className="display">A loose end in the workflow.</h2>
          <p>Return to a known step or open the documentation to find the path you need.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button to="/">
              Back to home <ArrowRight size={15} />
            </Button>
            <Button to="/docs" variant="ghost">
              Read the docs
            </Button>
          </div>
        </Card>
      </Section>
    </>
  );
}
