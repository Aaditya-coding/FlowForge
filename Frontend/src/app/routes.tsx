import { createBrowserRouter } from "react-router";
import HomePage from "../App";
import FeaturesPage from "../features-page";
import HowItWorksPage from "../how-it-works-page";
import UseCasesPage from "../use-cases-page";
import PricingPage from "../pricing-page";
import AboutPage from "../about-page";
import { BlogArticlePage, BlogListingPage } from "../blog-page";
import ContactPage from "../contact-page";
import LoginPage from "../login-page";
import SignupPage from "../signup-page";
import { LegalHubPage, PrivacyPage, TermsPage } from "../legal-page";
import { ApiReferencePage, DocsHubPage, DocsLayout, QuickStartPage, TutorialsPage } from "../docs";
import { Layout } from "../layout";
import { NotFoundPage } from "../pages";
import { AppLayout } from "../product/AppLayout";
import { RequireAuth } from "../product/RequireAuth";
import { DashboardPage, WorkflowsPage } from "../product/pages";
import { NewWorkflowPage, WorkflowBuilderPage } from "../product/WorkflowBuilder";
import { ExecutionsPage as ExecutionListPage } from "../product/ExecutionsPage";
import { ExecutionDetailPage as ExecutionTracePage } from "../product/ExecutionDetailPage";
import { TemplatesPage as TemplateLibraryPage } from "../product/TemplatesPage";
import { AnalyticsPage as AnalyticsDashboardPage } from "../product/AnalyticsPage";
import { SettingsPage as AccountSettingsPage } from "../product/SettingsPage";
import { RedirectIfAuthenticated } from "../product/RedirectIfAuthenticated";

export const router = createBrowserRouter([
  {
    Component: RedirectIfAuthenticated,
    children: [
      { path: "/login", Component: LoginPage },
      { path: "/signup", Component: SignupPage },
    ],
  },
  {
    path: "/app",
    Component: RequireAuth,
    children: [
      {
        Component: AppLayout,
        children: [
          { index: true, Component: DashboardPage },
          { path: "workflows", Component: WorkflowsPage },
          { path: "workflows/new", Component: NewWorkflowPage },
          { path: "workflows/:id", Component: WorkflowBuilderPage },
          { path: "executions", Component: ExecutionListPage },
          { path: "executions/:id", Component: ExecutionTracePage },
          { path: "templates", Component: TemplateLibraryPage },
          { path: "analytics", Component: AnalyticsDashboardPage },
          { path: "settings", Component: AccountSettingsPage },
        ],
      },
    ],
  },
  {
    path: "/",
    Component: Layout,
    children: [
      { index: true, Component: HomePage },
      { path: "features", Component: FeaturesPage },
      { path: "how-it-works", Component: HowItWorksPage },
      { path: "use-cases", Component: UseCasesPage },
      { path: "pricing", Component: PricingPage },
      { path: "about", Component: AboutPage },
      { path: "blog", Component: BlogListingPage },
      { path: "contact", Component: ContactPage },
      { path: "legal", Component: LegalHubPage },
      { path: "legal/privacy", Component: PrivacyPage },
      { path: "legal/terms", Component: TermsPage },
      {
        path: "docs",
        Component: DocsLayout,
        children: [
          { index: true, Component: DocsHubPage },
          { path: "quick-start", Component: QuickStartPage },
          { path: "tutorials", Component: TutorialsPage },
          { path: "api-reference", Component: ApiReferencePage },
        ],
      },
      { path: "blog/:slug", Component: BlogArticlePage },
      { path: "*", Component: NotFoundPage },
    ],
  },
]);
