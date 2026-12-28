import ContentPage from "@/components/site/ContentPage";

const MINUTES = [
  ["Minute zero", "Signup. Name, email, industry. No credit card."],
  ["Minute four", "The twelve questions. Sites, crew, what work you actually do, who your regulator is."],
  ["Minute six", "The pack loads. Registers, credential types, document templates, evidence packs and regulator clocks for your industry, already there."],
  ["Minute twelve", "The spreadsheet import. Columns mapped, every record previewed, nothing created until you confirm."],
  ["Minute nineteen", "The first generated document, built from your own records rather than a blank template."],
  ["Minute twenty-six", "The first expiry alert fires, to the person who can actually renew it."],
  ["Minute thirty", "The workplace is published. The gate QR and the visitor QR print, and the site tablet is registered for workers with no email."],
  ["Minute forty", "The crew opens the app. Each worker sees today's workplace, their clearance badge and one button to sign in. Anyone missing a ticket uploads a photo from the phone."],
  ["Minute fifty", "The first worker signs in at the gate. Cleared ones start; anyone not cleared is still on the evacuation list and the supervisor is told exactly why."],
];

export default function LiveInADay() {
  return (
    <ContentPage testid="live-in-a-day-page" eyebrow="Live in a day" title="What the first hour looks like."
      lede="Every other platform worth buying comes with an implementation project. This is the whole of ours."
      blocks={[
        ...MINUTES.map(([title, text]) => ({ title, text })),
        { title: "The same hour, by industry", text: [
          "Trades and Construction: the crew comes across from a spreadsheet and the first document is a SWMS for tomorrow's job.",
          "Hospitality: your equipment loads onto the temperature records and the first document is the council pack for the last ninety days.",
          "Transport and Logistics: the gap view maps what you hold against the Safety Management System Standard 2026 and the first document is your audit pack.",
          "Healthcare and Aged Care: your registration category sets the standards and the first document is a standards evidence pack.",
          "Retail: you roster one shift and SafeBase tells you which rostered worker is not inducted yet.",
        ] },
        { title: "If yours takes longer", text: "If yours takes longer than an hour, tell us. That is the product failing, not you using it wrong, and it is the only promise on this site we would be embarrassed to break." },
      ]} />
  );
}
