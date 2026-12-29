import CopyPage from "@/pages/site/CopyPage";

const SECURITY_TEXT = [
      { title: "Access", text: "Role based with a location overlay, so a manager sees their own sites and nothing else. Personal information such as dates of birth, licence numbers, medical certificates and screening results is restricted by field, not just by page." },
      { title: "AI", text: "Documents are generated using a third party model, Anthropic Claude. We do not use your data to train models, and generated content is yours. Every generated document is a draft until a person in your business approves it." },
      { title: "Retention and export", text: "You can export everything you have entered, at any time, on any plan, including while your account is read only. Records inside a statutory retention period cannot be deleted by anyone, including us, until that period ends." },
      { title: "Encryption", text: "Traffic between your browser, the mobile app and SafeBase is encrypted in transit. Ask us for the current at-rest encryption arrangements and we will put them in writing." },
      { title: "Subprocessors", text: "Anthropic for AI document generation, an email delivery provider for notifications, and a mapping provider for address lookup. We tell customers before adding a new subprocessor that handles their records." },
      { title: "Breach notification", text: "If an eligible data breach affects your records we notify you and the Office of the Australian Information Commissioner under the Notifiable Data Breaches scheme, and tell you what happened and what we did about it." },
      { title: "Training models on your data", text: "No. Your records are never used to train AI models, ours or anyone else's." },
      { title: "What we have not got", text: "We are not yet certified to ISO 27001 or SOC 2 and we do not claim to be. Ask us for the controls we run instead and our timeline for starting certification." },
];

export function SecurityPage() {
  return <CopyPage page="security" legal={SECURITY_TEXT} legalTitle="Security Details" />;
}

const ACCESSIBILITY_TEXT = [
      { title: "How we test", text: "We test with keyboard only, with screen readers on desktop and mobile, at 200 per cent zoom, and with reduced motion turned on." },
      { title: "The typeface", text: "The interface typeface is Atkinson Hyperlegible Next, drawn by the Braille Institute so that a capital I, a lowercase l and a numeral 1 cannot be confused. In a product where people read licence and reference numbers all day, that is worth more than a fashionable font." },
      { title: "Status never relies on colour", text: "Every state carries a word. A printed register in black and white is still readable, which matters because registers get printed for auditors." },
      { title: "Low vision setting", text: "A setting in your profile raises text size, strengthens borders, forces high contrast status colours and turns off non essential motion. It follows the person, not the account." },
      { title: "Known limitations", text: "We publish them here and keep the list current. If something blocks you, contact us and we will give you a workaround and a date." },
];

export function AccessibilityPage() {
  return <CopyPage page="accessibility" legal={ACCESSIBILITY_TEXT} legalTitle="How We Approach Accessibility" />;
}

const PRIVACY_TEXT = [
      { title: "What we collect", text: "Account details you give us, and the records you and your team enter, such as worker names, credentials and incident reports." },
      { title: "Why we collect it", text: "To provide the service you signed up for. We do not sell personal information and we do not use your records to train AI models." },
      { title: "Where it is stored", text: "In Australia, with backups in Australia." },
      { title: "Your rights", text: "You can ask to see or correct personal information we hold about you. Contact us and a person will respond within 30 days." },
];

export function PrivacyPage() {
  return <CopyPage page="privacy" legal={PRIVACY_TEXT} legalTitle="Privacy Policy Summary" />;
}

const TERMS_TEXT = [
      { title: "Trial", text: "Fourteen days, every feature, no credit card. When the trial ends your account becomes read only. Nothing is deleted." },
      { title: "Billing", text: "Prices are in Australian dollars and exclude GST. Monthly plans cancel at renewal. Annual plans are charged as ten months." },
      { title: "Your data", text: "Your records are yours. You can export them at any time, on any plan." },
      { title: "Not legal advice", text: "SafeBase is a compliance management system. It does not give legal advice and does not replace your regulator or your own adviser." },
];

export function TermsPage() {
  return <CopyPage page="terms" legal={TERMS_TEXT} legalTitle="Terms Summary" />;
}
