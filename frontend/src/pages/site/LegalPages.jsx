import { Link } from "react-router-dom";
import ContentPage from "@/components/site/ContentPage";

const Help = () => (
  <div className="sticky top-24 rounded-xl bg-brand-900 text-ink-inverse p-6">
    <p className="font-semibold">Need This in Writing?</p>
    <p className="mt-1 text-[14px] text-brand-200">Procurement teams can request our security answers as a document.</p>
    <Link to="/contact" className="mt-4 inline-flex h-10 px-4 items-center rounded-md bg-surface text-brand-800 text-[14px] font-semibold">Contact Us</Link>
  </div>
);

export function SecurityPage() {
  return <ContentPage testid="security-page" eyebrow="Security and data" title="Where your records live and who can reach them." aside={<Help />}
    lede="Procurement will ask these questions, so they are answered here rather than in a sales call." blocks={[
      { title: "Residency", text: "Your data is stored in Australia. Backups stay in Australia." },
      { title: "Access", text: "Role based with a location overlay, so a manager sees their own sites and nothing else. Personal information such as dates of birth, licence numbers, medical certificates and screening results is restricted by field, not just by page." },
      { title: "Our access", text: "Support staff can open your account only with a logged reason and a time limit, and the session is visibly labelled while it runs." },
      { title: "Workplace surveillance and location", text: "SafeBase records that a person was at a place when they sign in. Near-site location prompts are off by default. In NSW and the ACT they stay off for each worker until 14 days after written notice, or a shorter period the worker agrees to, and collection stops outside rostered hours. We never sign anyone in or out automatically, and we do not use facial recognition." },
      { title: "AI", text: "Documents are generated using a third party model, Anthropic Claude. We do not use your data to train models, and generated content is yours. Every generated document is a draft until a person in your business approves it." },
      { title: "Retention and export", text: "You can export everything you have entered, at any time, on any plan, including while your account is read only. Records inside a statutory retention period cannot be deleted by anyone, including us, until that period ends." },
      { title: "Encryption", text: "Traffic between your browser, the mobile app and SafeBase is encrypted in transit. Ask us for the current at-rest encryption arrangements and we will put them in writing." },
      { title: "Backup and recovery", text: "Records are backed up in Australia. Ask us for the current backup frequency and recovery targets and we will put them in writing." },
      { title: "After you cancel", text: "Your account stays readable and exportable after a plan or trial ends. Nothing is deleted without a request from you, and records inside a statutory retention period are kept for that period." },
      { title: "Subprocessors", text: "Anthropic for AI document generation, an email delivery provider for notifications, and a mapping provider for address lookup. We tell customers before adding a new subprocessor that handles their records." },
      { title: "Breach notification", text: "If an eligible data breach affects your records we notify you and the Office of the Australian Information Commissioner under the Notifiable Data Breaches scheme, and tell you what happened and what we did about it." },
      { title: "Training models on your data", text: "No. Your records are never used to train AI models, ours or anyone else's." },
      { title: "What we have not got", text: "We are not yet certified to ISO 27001 or SOC 2 and we do not claim to be. Ask us for the controls we run instead and our timeline for starting certification." },
    ]} />;
}

export function AccessibilityPage() {
  return <ContentPage testid="accessibility-page" eyebrow="Accessibility" title="Built to be used by people who do not see well."
    lede="SafeBase targets WCAG 2.2 level AA across the website, the application and the documents it produces." blocks={[
      { title: "How we test", text: "We test with keyboard only, with screen readers on desktop and mobile, at 200 per cent zoom, and with reduced motion turned on." },
      { title: "The typeface", text: "The interface typeface is Atkinson Hyperlegible Next, drawn by the Braille Institute so that a capital I, a lowercase l and a numeral 1 cannot be confused. In a product where people read licence and reference numbers all day, that is worth more than a fashionable font." },
      { title: "Status never relies on colour", text: "Every state carries a word. A printed register in black and white is still readable, which matters because registers get printed for auditors." },
      { title: "Low vision setting", text: "A setting in your profile raises text size, strengthens borders, forces high contrast status colours and turns off non essential motion. It follows the person, not the account." },
      { title: "Known limitations", text: "We publish them here and keep the list current. If something blocks you, contact us and we will give you a workaround and a date." },
    ]} />;
}

export function PrivacyPage() {
  return <ContentPage testid="privacy-page" eyebrow="Privacy" title="How SafeBase handles personal information."
    lede="SafeBase handles personal information under the Privacy Act 1988 and the Australian Privacy Principles." blocks={[
      { title: "What we collect", text: "Account details you give us, and the records you and your team enter, such as worker names, credentials and incident reports." },
      { title: "Why we collect it", text: "To provide the service you signed up for. We do not sell personal information and we do not use your records to train AI models." },
      { title: "Where it is stored", text: "In Australia, with backups in Australia." },
      { title: "Your rights", text: "You can ask to see or correct personal information we hold about you. Contact us and a person will respond within 30 days." },
    ]} />;
}

export function TermsPage() {
  return <ContentPage testid="terms-page" eyebrow="Terms" title="The terms you use SafeBase under."
    lede="A plain English summary. The full agreement is provided when you choose a plan." blocks={[
      { title: "Trial", text: "Fourteen days, every feature, no credit card. When the trial ends your account becomes read only. Nothing is deleted." },
      { title: "Billing", text: "Prices are in Australian dollars and exclude GST. Monthly plans cancel at renewal. Annual plans are charged as ten months." },
      { title: "Your data", text: "Your records are yours. You can export them at any time, on any plan." },
      { title: "Not legal advice", text: "SafeBase is a compliance management system. It does not give legal advice and does not replace your regulator or your own adviser." },
    ]} />;
}
