import { Link } from "react-router-dom";
import ContentPage from "@/components/site/ContentPage";
import { fillPrices } from "@/lib/pricing";

const Aside = ({ to = "/register", label = "Start 14 Day Free Trial" }) => (
  <div className="rounded-lg border border-border-strong bg-surface p-5 sticky top-24"><p className="font-semibold">See it on your own crew.</p>
    <Link to={to} className="mt-3 flex items-center justify-center h-11 rounded-md bg-brand-800 text-ink-inverse font-semibold" data-testid="content-aside-cta">{label}</Link></div>
);

// Written for the person who uses it, not the person who buys it.
export function WorkerAppPage() {
  return (
    <ContentPage testid="worker-app-page" eyebrow="Platform · For workers" title="Where am I working, and am I cleared to start." aside={<Aside />}
      lede="The SafeBase worker app opens on one screen with one obvious next action. It works with gloves on, in the sun, with no signal."
      blocks={[
        { title: "A Friday on site", text: ["You open the app and it shows today: Westfield Doncaster, HVAC rough-in, Level 3, and a badge that says Cleared or tells you in plain words what is missing, such as the SWMS for ceiling work being unsigned.", "One big button signs you in. Sign it, and you are cleared. Everything else, contacts, the muster point and the first aid officers, is one tap away and saved on the phone."] },
        { title: "Four ways to sign in", text: ["Scan the QR at the gate with your own phone. Tap Sign in on the Today screen. On a site tablet, tap your name and enter your own PIN, or scan the card or hard hat sticker with your QR code. If none of those work, sign in by hand with a reason.", "There is never a shared code or a date of birth lookup. A PIN belongs to one person and cannot be a date."] },
        { title: "No account needed", text: ["Most workers never log in. A worker without an email still has a complete record and still signs in on a site device with their own PIN. For a builder with twelve casuals and three subbies, that is the difference between a system people use and a spreadsheet."] },
        { title: "When you are not cleared", text: ["You are still on the evacuation list. SafeBase always records that you are on site, then checks whether you can start. If you cannot, it says exactly why and gives you two fixes: sign now, or call your supervisor. The supervisor is told straight away."] },
        { title: "No reception", text: ["Basements, tunnels, regional depots and client homes. The sign-in is captured on the phone, marked provisional, and checked again when the phone finds signal. Nothing is lost and you are never blocked by the lift lobby."] },
        { title: "Your passport follows you", text: ["Your licences and tickets sit on you, not on an employer. Upload a photo once and every SafeBase workplace that needs it can see it, with how it was checked: sighted by a named person, or checked against the register on a date. We never call a photo Verified."] },
        { title: "What we never store", text: ["Medical conditions, criminal history, union membership or face templates. A fitness for duty declaration records fit, fit with restrictions or not fit, and the restriction in work terms. Never the reason."] },
        { title: "Location, only with notice", text: ["In NSW and the ACT, near-site prompts stay off for you until 14 days after written notice, or until you agree to a shorter period. SafeBase never signs you in or out automatically."] },
        { title: "One screen per industry", text: ["A carpenter sees Sign in to site. A carer sees Start visit, with the participant's risk note to acknowledge first. A driver sees Start pre-start on the truck. A bar attendant and a retail assistant see Clock on. Same app, the right words."] },
      ]} />
  );
}

export function NdisPage() {
  return (
    <ContentPage testid="ndis-page" eyebrow="Industries · NDIS and Home Care" title="NDIS and home care is its own regulator, its own screening and its own workforce." aside={<Aside to="/pricing?industry=ndis" label="See NDIS Pricing" />}
      lede={fillPrices("Priced separately from residential aged care: from {ndis.e.base} a month including {ndis.e.incl} active participants, then {ndis.e.rate} a participant.")}
      blocks={[
        { title: "Worker screening is the gate", text: ["The NDIS Practice Standards (Worker Screening) Rules allow a worker into a risk assessed role only with a clearance. SafeBase stores the outcome only: status, expiry, date checked and who checked. No clearance, no start.", "There is no screening API, so when the portal emails you a status change, SafeBase raises a re-check task for the person who manages screening."] },
        { title: "Need-to-know before the visit", text: ["A participant's risk note must be acknowledged before the visit can start, and only the assigned worker sees it, for the visit. When the visit ends it is cleared from the phone, because a support worker's phone should not carry a list of vulnerable people's addresses."] },
        { title: "Reportable incidents and the clock", text: ["Reportable incidents to the NDIS Commission run against the 24 hour and 5 business day deadlines from when a worker became aware, with the draft started and a different person submitting."] },
        { title: "Lone visits", text: ["A worker turns on a lone visit check-in for the visit. A missed check-in escalates through your responder chain until someone claims it. SafeBase is not a monitored service; you choose who responds."] },
        { title: "Transporting a participant", text: ["A worker who drives a participant somewhere can end the visit at a different place, without being stuck signed in at the home."] },
        { title: "Occupational violence", text: ["Reporting aligned to the regulator guidance for disability and youth care, with a support task for the worker afterwards."] },
      ]} />
  );
}
