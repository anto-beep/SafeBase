import { titleCase } from "@/lib/titleCase";
import { useState } from "react";
import { EnvelopeSimple, Buildings, Lifebuoy, Handshake, CheckCircle, Question, PlugsConnected, ShieldCheck } from "@phosphor-icons/react";
import { usePageMeta } from "@/components/site/Blocks";
import { HEROES_V2 } from "@/data/website.v2";
import api from "@/lib/api";
import MarketingLayout from "@/components/marketing/Layout";
import { Container } from "@/components/site/Primitives";
import { INDUSTRY_NAV } from "@/data/site.copy";
import { siteCase } from "@/lib/titleCase";

const TOPICS = [["sales", "Pricing and Plans", Buildings], ["support", "Account Help", Lifebuoy], ["product", "Product Question", Question], ["integrations", "Integrations", PlugsConnected], ["privacy", "Privacy and Accessibility", ShieldCheck], ["partners", "Partnerships", Handshake]];
void EnvelopeSimple;
const input = "mt-1 w-full h-11 px-3 rounded-md border border-border-strong bg-surface text-[15px] focus:border-brand-600";

export default function Contact() {
  usePageMeta("/contact");
  const [f, setF] = useState({ topic: "sales", name: "", email: "", company: "", phone: "", industry: "", message: "" });
  const [state, setState] = useState("idle");
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const valid = f.name.trim() && /.+@.+\..+/.test(f.email) && f.message.trim().length >= 10;
  const submit = async (e) => {
    e.preventDefault();
    if (!valid) { setErr("Add your name, a valid email and a message of at least 10 characters."); return; }
    setState("sending"); setErr(null);
    try { await api.post("/contact", f); setState("sent"); } catch { setState("idle"); setErr("Your message did not send. Try again in a moment."); }
  };
  return (
    <MarketingLayout>
      <section className="bg-[image:var(--gradient-wash)]">
        <Container className="py-14 md:py-20 grid lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5">
            <p className="text-[13.5px] font-semibold text-brand-600">Contact</p>
            <h1 className="mt-2 font-display font-semibold text-[34px] md:text-[48px] leading-[1.06] [text-wrap:balance] tracking-[-0.03em]">{titleCase(HEROES_V2.contact[0])}</h1>
            <p className="mt-5 text-[17px] text-ink-secondary">{HEROES_V2.contact[1]}</p>
            <p className="mt-4 text-[14.5px] font-medium text-brand-900 bg-highlight-tint rounded-md px-3 py-2" data-testid="contact-privacy-note">{HEROES_V2.contact[2]}</p>
            <ul className="mt-8 space-y-3">
              {["Compare plans against your numbers", "Check how a particular process works", "Ask about a technical connection"].map((t) => <li key={t} className="flex gap-2 text-[15px] font-medium"><CheckCircle size={18} weight="fill" className="text-brand-600" aria-hidden="true" />{t}</li>)}
            </ul>
          </div>
          <div className="lg:col-span-7">
            {state === "sent" ? (
              <div className="rounded-[20px] bg-surface border border-border-subtle shadow-md p-10 text-center" role="status" data-testid="contact-success">
                <span className="w-14 h-14 rounded-full bg-brand-100 text-brand-700 inline-flex items-center justify-center"><CheckCircle size={30} weight="fill" /></span>
                <h2 className="mt-4 font-display font-semibold text-[26px]">Message received</h2>
                <p className="mt-2 text-ink-secondary">Thanks, {f.name.split(" ")[0]}. We will reply to {f.email} within one business day.</p>
              </div>
            ) : (
              <form onSubmit={submit} noValidate className="rounded-[20px] bg-surface border border-border-subtle shadow-md p-6 md:p-8" data-testid="contact-form">
                <fieldset>
                  <legend className="text-[13.5px] font-semibold">What is it about?</legend>
                  <div className="mt-2 grid sm:grid-cols-2 gap-2">{TOPICS.map(([k, l, Icon]) => (
                    <button key={k} type="button" aria-pressed={f.topic === k} onClick={() => setF({ ...f, topic: k })} className={`flex items-center gap-3 h-12 px-4 rounded-lg border text-left text-[14px] font-medium transition-colors duration-150 ${f.topic === k ? "border-brand-600 bg-brand-50 text-brand-800" : "border-border-subtle hover:border-brand-300"}`} data-testid={`contact-topic-${k}`}><Icon size={18} aria-hidden="true" />{l}</button>
                  ))}</div>
                </fieldset>
                <div className="mt-5 grid sm:grid-cols-2 gap-4">
                  <label className="text-[13.5px] font-medium">Full name<span className="req-tag">Required</span><input className={input} value={f.name} onChange={set("name")} autoComplete="name" required data-testid="contact-name" /></label>
                  <label className="text-[13.5px] font-medium">Work email<span className="req-tag">Required</span><input className={input} type="email" value={f.email} onChange={set("email")} autoComplete="email" required data-testid="contact-email" /></label>
                  <label className="text-[13.5px] font-medium">Business name<input className={input} value={f.company} onChange={set("company")} autoComplete="organization" data-testid="contact-company" /></label>
                  <label className="text-[13.5px] font-medium">Phone (Optional)<input className={input} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" data-testid="contact-phone" /></label>
                  <label className="text-[13.5px] font-medium sm:col-span-2">Industry<select className={input} value={f.industry} onChange={set("industry")} data-testid="contact-industry"><option value="">Choose your industry</option>{INDUSTRY_NAV.map((i) => <option key={i.slug} value={i.slug}>{siteCase(i.name)}</option>)}</select></label>
                  <label className="text-[13.5px] font-medium sm:col-span-2">Message<span className="req-tag">Required</span><textarea className={`${input} h-36 py-2`} value={f.message} onChange={set("message")} required data-testid="contact-message" /></label>
                </div>
                {err && <p role="alert" className="mt-4 text-[13.5px] text-danger" data-testid="contact-error">{err}</p>}
                <button type="submit" disabled={state === "sending"} className="mt-6 w-full h-12 rounded-md bg-brand text-ink-inverse font-semibold hover:bg-brand-hover disabled:opacity-60" data-testid="contact-submit">{state === "sending" ? "Sending…" : "Send Message"}</button>
                <p className="mt-3 text-[12px] text-ink-muted text-center">We use these details only to reply to you.</p>
              </form>
            )}
          </div>
        </Container>
      </section>
    </MarketingLayout>
  );
}
