import {
  AgentChat,
  BentoGrid,
  ExecutionShowcase,
  Hero,
  HowItWorks,
  Integrations,
  PhaseTabs,
  Roadmap,
  UseCaseTabs,
} from "./components";
import { CTABand } from "./shared";

export default function HomePage() {
  return (
    <>
      <Hero />
      <Integrations />
      <PhaseTabs />
      <BentoGrid />
      <ExecutionShowcase />
      <AgentChat />
      <UseCaseTabs />
      <HowItWorks />
      <Roadmap />
      <CTABand />
    </>
  );
}
