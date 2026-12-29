import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import HvaMap from "@/pages/transport/HvaMap";
import { FoodSafetyMap, AgedCareMap } from "@/pages/IndustryEvidenceMaps";
import Assets from "@/pages/Assets";
import Consultation from "@/pages/Consultation";
import AskSafeBase from "@/pages/AskSafeBase";
import RiskLibraryPage from "@/pages/risk/RiskLibraryPage";
import DraftGuard from "@/components/DraftGuard";
import "@/App.css";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmHost } from "@/components/ConfirmDialog";
import SiteHome from "@/pages/site/Home";
import Signup from "@/pages/site/Signup";
import SitePricing from "@/pages/site/Pricing";
import Platform from "@/pages/site/Platform";
import Contact from "@/pages/site/Contact";
import { SecurityPage, AccessibilityPage, PrivacyPage, TermsPage } from "@/pages/site/LegalPages";
import ResourcesHub from "@/pages/site/Resources";
import IndustryPage from "@/pages/site/IndustryPage";
import RegistersHub from "@/pages/RegistersHub";
import TradesSetup from "@/pages/TradesSetup";
import ImportPeople from "@/pages/ImportPeople";
import MeasuresPage from "@/pages/MeasuresPage";
import PeopleAccess from "@/pages/PeopleAccess";
import ContractorManagement from "@/pages/ContractorManagement";
import PolicyGroups from "@/pages/PolicyGroups";
import SitePolicies from "@/pages/SitePolicies";
import EventsPage from "@/pages/EventsPage";
import ConfidentialReports from "@/pages/ConfidentialReports";
import DashboardsPage from "@/pages/DashboardsPage";
import { AcceptInvite, JoinSelfRegister, ContractorPortal, SpeakUp, SpeakUpThread } from "@/pages/public/PublicFlows";
import { InjuryCases, Permits, PublicPermit, Observations, HealthMonitoring, MeetingsDrills } from "@/pages/WhsModules";
import CapabilitiesPage from "@/pages/CapabilitiesPage";
import InternalAdminApp from "@/internal-admin/InternalAdminApp";
import AccessibilityWidget from "@/components/AccessibilityWidget";
import ChatWidget from "@/components/ChatWidget";
import ScrollToTop from "@/components/ScrollToTop";
import { loadPricingCatalogue } from "@/lib/pricingService";

// Kick off the live pricing catalogue fetch at app boot so the bundled
// fallback gets overlaid with backend values before users hit /pricing or
// the Plan Right-sizer.
if (typeof window !== "undefined") {
  loadPricingCatalogue();
}
import Landing from "@/pages/HomeMultiIndustry";
import IndustriesOverview from "@/pages/industries/IndustriesOverview";
import IndustryTrades from "@/pages/industries/IndustryTrades";
import IndustryHospitality from "@/pages/industries/IndustryHospitality";
import IndustryTransport from "@/pages/industries/IndustryTransport";
import IndustryHealthcare from "@/pages/industries/IndustryHealthcare";
import IndustryRetail from "@/pages/industries/IndustryRetail";
import Login from "@/pages/Login";
import ForgotPassword from "@/pages/ForgotPassword";
import ForgotEmail from "@/pages/ForgotEmail";
import ResetPassword from "@/pages/ResetPassword";
import Register from "@/pages/Register";
import AuthCallback from "@/pages/AuthCallback";
import DashboardLayout from "@/pages/DashboardLayout";
import Dashboard from "@/pages/Dashboard";
import Documents from "@/pages/Documents";
import DocumentView from "@/pages/DocumentView";
import Incidents from "@/pages/Incidents";
import IncidentRegister from "@/pages/incident/IncidentRegister";
import SubmitIncident from "@/pages/incident/SubmitIncident";
import IncidentDetail from "@/pages/incident/IncidentDetail";
import IncidentWorkspace from "@/pages/incident/IncidentWorkspace";
import useRequiredLabels from "@/lib/useRequiredLabels";
import FormConfigPage from "@/pages/FormConfigPage";
import PublicIncidentsPage, { PublicIncidentForm } from "@/pages/incident/PublicIncidents";
import Workers from "@/pages/Workers";
import Licences from "@/pages/Licences";
import MyWork from "@/pages/siteops/MyWork";
import { WorkerAppPage } from "@/pages/site/WorkerAndNdis";
import AnalyticsPage from "@/pages/site/Analytics";
import Passport from "@/pages/siteops/Passport";
import MyCredentials from "@/pages/siteops/MyCredentials";
import SwmsSign from "@/pages/siteops/SwmsSign";
import PackView from "@/pages/siteops/PackView";
import SiteOps from "@/pages/siteops/SiteOps";
import { DevicePage, VisitPage } from "@/pages/public/VisitDevice";
import Notifications from "@/pages/Notifications";
import DowngradeCheck from "@/pages/DowngradeCheck";
import Settings from "@/pages/Settings";
import ToolboxTalks from "@/pages/safety/ToolboxTalks";
import Plant from "@/pages/safety/Plant";
import Substances from "@/pages/safety/Substances";
import Inspections from "@/pages/safety/Inspections";
import InspectionDetail from "@/pages/safety/InspectionDetail";
import SecurityAlerts from "@/pages/SecurityAlerts";
import MfaSetup from "@/pages/MfaSetup";
import TeamSetup from "@/pages/TeamSetup";
import VenueRegister, { RegulatoryRules } from "@/pages/VenueRegister";
import TrainingRecords from "@/pages/TrainingRecords";
import MyInductions, { InductionCertificate, TakeInduction } from "@/pages/MyInductions";
import RiskRegister from "@/pages/safety/RiskRegister";
import FirstAidPpe from "@/pages/safety/FirstAidPpe";
import Reports from "@/pages/Reports";
import ReportRegister from "@/pages/ReportRegister";
import NewEmployee from "@/pages/workflows/NewEmployee";
import IncidentResolution from "@/pages/workflows/IncidentResolution";  // (legacy, link removed from nav)
import SwmsJobStart from "@/pages/workflows/SwmsJobStart";
import AnnualReview from "@/pages/workflows/AnnualReview";
import Subcontractor from "@/pages/workflows/Subcontractor";
import Tradeinduct from "@/pages/Tradeinduct";import InductionPublic from "@/pages/InductionPublic";
import AddOnsMarketplace from "@/pages/AddOnsMarketplace";
import AIDocsPage from "@/pages/AIDocsPage";
import IndustryResourcesPage from "@/pages/IndustryResourcesPage";
import HospitalityFoodSafety from "@/pages/hospitality/FoodSafetyPage";
import TransportFleetCoR from "@/pages/transport/FleetCoRPage";
import HealthcareCareQuality from "@/pages/healthcare/CareQualityPage";
import RetailInductionsLoneWorker from "@/pages/retail/InductionsLoneWorkerPage";
import ComplianceInboxPage from "@/pages/ComplianceInboxPage";
import TradecheckMarketplace from "@/pages/TradecheckMarketplace";
import TradecheckMy from "@/pages/TradecheckMy";
import PartnerPortal from "@/pages/PartnerPortal";
import PartnerBranding from "@/pages/PartnerBranding";
import MobileWorker from "@/pages/MobileWorker";
import Blog from "@/pages/Blog";
import BlogPost from "@/pages/BlogPost";
import TemplatesLibrary from "@/pages/TemplatesLibrary";
import HvaReadiness from "@/pages/site/HvaReadiness";
import GovernancePage from "@/pages/GovernancePage";
import CopyPage from "@/pages/site/CopyPage";
import StateGuide from "@/pages/StateGuide";
import FineCalculator from "@/pages/FineCalculator";
import Webhooks from "@/pages/Webhooks";
import Automations from "@/pages/Automations";
import LibraryPage from "@/pages/risk/LibraryPage";
import RiskRegisterPage from "@/pages/risk/RiskRegisterPage";
import CapaRegister from "@/pages/capa/CapaRegister";
import MyInbox from "@/pages/MyInbox";
import HazardLibrary from "@/pages/HazardLibrary";
import Sites from "@/pages/Sites";
import SiteProfile from "@/pages/SiteProfile";
import SupportPage from "@/pages/SupportPage";
import SystemLogs from "@/pages/SystemLogs";
import ExportsPage from "@/pages/ExportsPage";
import CustomDashboards from "@/pages/CustomDashboards";
import RiskForm from "@/pages/risk/RiskForm";
import RiskDetail from "@/pages/risk/RiskDetail";
import ReviewForm from "@/pages/risk/ReviewForm";
import SwmsRevisionsPage from "@/pages/risk/SwmsRevisionsPage";
import CompetencyMatrix from "@/pages/CompetencyMatrix";
import SwmsLibraryPage from "@/pages/swms/SwmsLibraryPage";
import SwmsGenerator from "@/pages/swms/SwmsGenerator";
import SwmsSignPublic from "@/pages/swms/SwmsSignPublic";
import DocumentLibraryHub from "@/pages/docs/DocumentLibraryHub";
import DocumentListPage from "@/pages/docs/DocumentListPage";
import DocumentForm from "@/pages/docs/DocumentForm";
import ServiceSwms from "@/pages/services/ServiceSwms";
import ServicePeople from "@/pages/services/ServicePeople";
import ServiceIntelligence from "@/pages/services/ServiceIntelligence";
import Pricing from "@/pages/Pricing";
import Franchises from "@/pages/Franchises";
import Resources from "@/pages/Resources";
import ResourceArticle from "@/pages/ResourceArticle";
import Ecosystem from "@/pages/Ecosystem"; // kept as import for redirect only
import PlanRightsizer from "@/pages/PlanRightsizer";
import IndustryRiskCalculator from "@/pages/IndustryRiskCalculator";
import BookDemo from "@/pages/BookDemo";
import CredentialExpiryCalculator from "@/pages/CredentialExpiryCalculator";
import InsuranceDiscountCalculator from "@/pages/InsuranceDiscountCalculator";
import RegulatoryDigest from "@/pages/RegulatoryDigest";
import AdminDemoRequests from "@/pages/AdminDemoRequests";
import RegulatorPipelinePage from "@/pages/RegulatorPipelinePage";
import NdisCompliancePage from "@/pages/seo/NdisCompliancePage";
import CorCompliancePage from "@/pages/seo/CorCompliancePage";
import HaccpCompliancePage from "@/pages/seo/HaccpCompliancePage";
import Consulting from "@/pages/Consulting";
import TradeInduct from "@/pages/products/TradeInduct";
import TradeCheck from "@/pages/products/TradeCheck";

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center label-eyebrow">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.team_setup_pending && !user.mfa_setup_required) return <Navigate to="/team-setup" replace />;
  return children;
}

function AppRouter() {
  const location = useLocation();
  if (location.hash?.includes("session_id=")) {
    return <AuthCallback />;
  }
  return (
    <Routes>
      <Route path="/" element={<SiteHome />} />
      <Route path="/industries" element={<IndustriesOverview />} />
      <Route path="/industries/trades" element={<IndustryPage slug="trades" />} />
      <Route path="/industries/hospitality" element={<IndustryPage slug="hospitality" />} />
      <Route path="/industries/transport" element={<IndustryPage slug="transport" />} />
      <Route path="/industries/healthcare" element={<IndustryPage slug="healthcare" />} />
      <Route path="/industries/retail" element={<IndustryPage slug="retail" />} />
      <Route path="/ecosystem" element={<Navigate to="/services/swms" replace />} />
      <Route path="/plan-rightsizer" element={<PlanRightsizer />} />
      <Route path="/risk-calculator" element={<IndustryRiskCalculator />} />
      <Route path="/credential-expiry-calculator" element={<CredentialExpiryCalculator />} />
      <Route path="/insurance-discount-calculator" element={<InsuranceDiscountCalculator />} />
      <Route path="/regulatory-digest" element={<RegulatoryDigest />} />
      <Route path="/seo/ndis-compliance" element={<NdisCompliancePage />} />
      <Route path="/seo/cor-compliance" element={<CorCompliancePage />} />
      <Route path="/seo/haccp-compliance" element={<HaccpCompliancePage />} />
      <Route path="/book-demo" element={<BookDemo />} />
      <Route path="/services/swms" element={<ServiceSwms />} />
      <Route path="/services/incidents" element={<Navigate to="/platform#incidents" replace />} />
      <Route path="/services/people" element={<ServicePeople />} />
      <Route path="/services/intelligence" element={<ServiceIntelligence />} />
      <Route path="/products/tradeinduct" element={<TradeInduct />} />
      <Route path="/products/tradecheck" element={<TradeCheck />} />
      <Route path="/products/academy" element={<Navigate to="/" replace />} />
      <Route path="/consulting" element={<Consulting />} />
      <Route path="/pricing" element={<SitePricing />} />
      <Route path="/platform" element={<Platform />} />
      <Route path="/platform/workers" element={<WorkerAppPage />} />
      <Route path="/platform/analytics" element={<AnalyticsPage />} />
      <Route path="/industries/ndis-home-care" element={<Navigate to="/industries/healthcare#community" replace />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/security" element={<SecurityPage />} />
      <Route path="/accessibility" element={<AccessibilityPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/partners" element={<CopyPage page="partners" />} />
      <Route path="/franchises" element={<Franchises />} />
      <Route path="/resources" element={<ResourcesHub />} />
      <Route path="/resources/:industry" element={<IndustryResourcesPage />} />
      <Route path="/resources/:industry/:slug" element={<ResourceArticle />} />
      <Route path="/about" element={<CopyPage page="about" />} />
      <Route path="/login" element={<Login />} />
      <Route path="/mfa-setup" element={<MfaSetup />} />
      <Route path="/team-setup" element={<TeamSetup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/forgot-email" element={<ForgotEmail />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/register" element={<Signup />} />
      <Route path="/signup" element={<Navigate to="/register" replace />} />
      <Route path="/accept-invite/:token" element={<AcceptInvite />} />
      <Route path="/join/:token" element={<JoinSelfRegister />} />
      <Route path="/contractor/:token" element={<ContractorPortal />} />
      <Route path="/speak-up/:token" element={<SpeakUp />} />
      <Route path="/report-incident/:token" element={<PublicIncidentForm />} />
      <Route path="/speak-up-thread" element={<SpeakUpThread />} />
      <Route path="/permit/:token" element={<PublicPermit />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/tradecheck" element={<TradecheckMarketplace />} />
      <Route path="/blog" element={<Blog />} />
      <Route path="/blog/:slug" element={<BlogPost />} />
      <Route path="/templates" element={<TemplatesLibrary />} />
      <Route path="/compare" element={<CopyPage page="compare" />} />
      <Route path="/hva-readiness" element={<HvaReadiness />} />
      <Route path="/live-in-a-day" element={<CopyPage page="live-in-a-day" />} />
      <Route path="/guides" element={<StateGuide />} />
      <Route path="/guides/:state" element={<StateGuide />} />
      <Route path="/tools/fine-calculator" element={<FineCalculator />} />
      <Route path="/integrations" element={<CopyPage page="integrations" />} />
      <Route path="/enterprise" element={<Navigate to="/pricing" replace />} />
      <Route path="/induct/:code" element={<InductionPublic />} />
      <Route path="/visit/:token" element={<VisitPage />} />
      <Route path="/device/:token" element={<DevicePage />} />
      <Route path="/swms/sign/:token" element={<SwmsSignPublic />} />
      <Route path="/worker" element={<Protected><MobileWorker /></Protected>} />
      <Route path="/dashboard" element={<Protected><DashboardLayout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="documents" element={<Documents />} />
        <Route path="documents/:documentId" element={<DocumentView />} />
        <Route path="incidents" element={<IncidentRegister />} />
        <Route path="incidents/legacy" element={<Incidents />} />
        <Route path="incidents/new" element={<SubmitIncident />} />
        <Route path="incidents/:incident_id" element={<IncidentWorkspace />} />
        <Route path="incidents/:incident_id/classic" element={<IncidentDetail />} />
        <Route path="public-incidents" element={<PublicIncidentsPage />} />
        <Route path="form-config" element={<FormConfigPage />} />
        <Route path="workers" element={<Workers />} />
        <Route path="licences" element={<Licences />} />
        <Route path="my-work" element={<MyWork />} />
        <Route path="my-work/:siteId" element={<MyWork />} />
        <Route path="passport" element={<Passport />} />
        <Route path="my-credentials" element={<MyCredentials />} />
        <Route path="my-inductions" element={<MyInductions />} />
        <Route path="training-records" element={<TrainingRecords />} />
        <Route path="doc-catalogue" element={<Navigate to="/dashboard/document-library" replace />} />
        <Route path="venue-register" element={<VenueRegister />} />
        <Route path="regulatory-rules" element={<RegulatoryRules />} />
        <Route path="my-inductions/:aid" element={<TakeInduction />} />
        <Route path="my-inductions/:aid/certificate" element={<InductionCertificate />} />
        <Route path="swms-sign/:id" element={<SwmsSign />} />
        <Route path="packs/:id" element={<PackView />} />
        <Route path="site-ops" element={<SiteOps />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="settings" element={<Settings />} />
        <Route path="settings/downgrade" element={<DowngradeCheck />} />
        <Route path="toolbox-talks" element={<ToolboxTalks />} />
        <Route path="plant" element={<Plant />} />
        <Route path="substances" element={<Substances />} />
        <Route path="inspections" element={<Inspections />} />
        <Route path="inspections/:item_id" element={<InspectionDetail />} />
        <Route path="security-alerts" element={<SecurityAlerts />} />
        <Route path="risks" element={<RiskRegister />} />
        <Route path="first-aid-ppe" element={<FirstAidPpe />} />
        <Route path="reports" element={<Reports />} />
        <Route path="report-register" element={<ReportRegister />} />
        <Route path="workflows/new-employee" element={<NewEmployee />} />
        <Route path="workflows/incident-resolution" element={<IncidentResolution />} />
        <Route path="workflows/swms-job-start" element={<SwmsJobStart />} />
        <Route path="workflows/annual-review" element={<AnnualReview />} />
        <Route path="workflows/subcontractor" element={<Subcontractor />} />
        <Route path="tradeinduct" element={<Tradeinduct />} />
        <Route path="tradecheck" element={<TradecheckMy />} />
        <Route path="academy" element={<Navigate to="/dashboard" replace />} />
        <Route path="partner" element={<PartnerPortal />} />
        <Route path="partner/branding" element={<PartnerBranding />} />
        <Route path="library/processes" element={<LibraryPage kind="process" />} />
        <Route path="library/activities" element={<LibraryPage kind="activity" />} />
        <Route path="library/tasks" element={<LibraryPage kind="task" />} />
        <Route path="library/controls" element={<LibraryPage kind="control" />} />
        <Route path="risk-register" element={<RiskRegisterPage />} />
        <Route path="risk-register/new" element={<RiskForm />} />
        <Route path="risk-register/reviews/new" element={<ReviewForm />} />
        <Route path="risk-register/reviews/:review_id" element={<ReviewForm />} />
        <Route path="risk-register/:risk_id" element={<RiskDetail />} />
        <Route path="risk-register/:risk_id/edit" element={<RiskForm />} />
        <Route path="capa" element={<CapaRegister />} />
        <Route path="inbox" element={<MyInbox />} />
        <Route path="hazards" element={<HazardLibrary />} />
        <Route path="risk-library/:kind" element={<RiskLibraryPage />} />
        <Route path="ask" element={<AskSafeBase />} />
        <Route path="hva-map" element={<HvaMap />} />
        <Route path="food-safety-map" element={<FoodSafetyMap />} />
        <Route path="aged-care-map" element={<AgedCareMap />} />
        <Route path="assets" element={<Assets />} />
        <Route path="consultation" element={<Consultation />} />
        <Route path="sites" element={<Sites />} />
        <Route path="sites/:siteId" element={<SiteProfile />} />
        <Route path="support" element={<SupportPage />} />
        <Route path="system-logs" element={<SystemLogs />} />
        <Route path="exports" element={<ExportsPage />} />
        <Route path="custom-dashboards" element={<CustomDashboards />} />
        <Route path="swms-revisions" element={<SwmsRevisionsPage />} />
        <Route path="competency-matrix" element={<CompetencyMatrix />} />
        <Route path="swms" element={<SwmsLibraryPage />} />
        <Route path="swms/new" element={<SwmsGenerator />} />
        <Route path="swms/:swms_id" element={<SwmsGenerator />} />
        <Route path="document-library" element={<DocumentLibraryHub />} />
        <Route path="document-library/:doc_type" element={<DocumentListPage />} />
        <Route path="document-library/:doc_type/new" element={<DocumentForm />} />
        <Route path="document-library/doc/:doc_id" element={<DocumentForm />} />
        <Route path="webhooks" element={<Webhooks />} />
        <Route path="automations" element={<Automations />} />
        <Route path="addons" element={<AddOnsMarketplace />} />
        <Route path="academy-app" element={<Navigate to="/dashboard" replace />} />
        <Route path="ai-docs" element={<AIDocsPage />} />
        <Route path="food-safety" element={<HospitalityFoodSafety />} />
        <Route path="cor" element={<TransportFleetCoR />} />
        <Route path="care-quality" element={<HealthcareCareQuality />} />
        <Route path="inductions" element={<RetailInductionsLoneWorker />} />
        <Route path="compliance-inbox" element={<ComplianceInboxPage />} />
        <Route path="admin/demos" element={<AdminDemoRequests />} />
        <Route path="regulator-cases" element={<RegulatorPipelinePage />} />
        <Route path="registers" element={<RegistersHub />} />
        <Route path="setup" element={<TradesSetup />} />
        <Route path="import" element={<ImportPeople />} />
        <Route path="measures" element={<MeasuresPage />} />
        <Route path="my-dashboards" element={<DashboardsPage />} />
        <Route path="people-access" element={<PeopleAccess />} />
        <Route path="contractors" element={<ContractorManagement />} />
        <Route path="policy-groups" element={<PolicyGroups />} />
        <Route path="site-policies" element={<SitePolicies />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="confidential-reports" element={<ConfidentialReports />} />
        <Route path="injury-cases" element={<InjuryCases />} />
        <Route path="governance/:module" element={<GovernancePage />} />
        <Route path="permits" element={<Permits />} />
        <Route path="observations" element={<Observations />} />
        <Route path="health-monitoring" element={<HealthMonitoring />} />
        <Route path="meetings-drills" element={<MeetingsDrills />} />
        <Route path="capabilities" element={<CapabilitiesPage />} />
      </Route>
      <Route path="/products/safeinduct" element={<Navigate to="/addon/safeinduct" replace />} />
      <Route path="/products/safecheck" element={<Navigate to="/addon/safecheck" replace />} />
      <Route path="/addon/safeinduct" element={<Navigate to="/products/tradeinduct" replace />} />
      <Route path="/addon/safecheck" element={<Navigate to="/products/tradecheck" replace />} />
      <Route path="/addon/academy" element={<Navigate to="/" replace />} />
      <Route path="/safetradie" element={<Navigate to="/" replace />} />
      <Route path="/features" element={<Navigate to="/industries" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  useRequiredLabels("body");
  return (
    <div className="App">
      <BrowserRouter>
        <Routes>
          {/* Internal admin lives in its OWN auth context, isolated from customer auth */}
          <Route path="/internal-admin/*" element={<InternalAdminApp />} />
          {/* Everything else uses the customer AuthProvider */}
          <Route path="/*" element={
            <AuthProvider>
              <ScrollToTop />
              <AppRouter />
              <DraftGuard />
              <AccessibilityWidget />
              <ChatWidget />
            </AuthProvider>
          } />
        </Routes>
        <Toaster position="bottom-center" offset={56} visibleToasts={3} closeButton />
        <ConfirmHost />
      </BrowserRouter>
    </div>
  );
}
