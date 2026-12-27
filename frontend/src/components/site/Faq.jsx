import { Link } from "react-router-dom";
import { ChatCircleText } from "@phosphor-icons/react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Container } from "@/components/site/Primitives";
import { titleCase } from "@/lib/titleCase";

export default function Faq({ title = "Questions people actually ask", items, testid = "faq" }) {
  return (
    <section className="py-14 md:py-24 bg-surface-sunken" data-testid={testid}>
      <script type="application/ld+json">{JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) })}</script>
      <Container className="grid lg:grid-cols-12 gap-10">
        <div className="lg:col-span-4">
          <p className="text-[13.5px] font-semibold text-brand-600">FAQ</p>
          <h2 className="mt-2 font-display font-extrabold text-[42px] md:text-[64px] leading-[1.02] tracking-[-0.03em]">
            <span className="bg-gradient-to-r from-brand-800 via-brand to-[#0284c7] bg-clip-text text-transparent">{titleCase(title)}</span>
            <span aria-hidden="true" className="block mt-3 h-1.5 w-16 rounded-full bg-gradient-to-r from-brand to-[#0284c7]" />
          </h2>
          <div className="mt-8 rounded-xl bg-brand-900 text-ink-inverse p-6">
            <ChatCircleText size={26} className="text-brand-300" aria-hidden="true" />
            <p className="mt-3 font-semibold text-[17px]">Still have a question?</p>
            <p className="mt-1 text-[14px] text-brand-200">Send us a message and we reply within one business day.</p>
            <Link to="/contact" className="mt-4 inline-flex items-center h-10 px-4 rounded-md bg-surface text-brand-800 text-[14px] font-semibold hover:bg-brand-50" data-testid={`${testid}-contact`}>Contact Us</Link>
          </div>
        </div>
        <Accordion type="single" collapsible className="lg:col-span-8 space-y-3">
          {items.map(([q, a], i) => (
            <AccordionItem key={q} value={`q${i}`} className="bg-surface rounded-xl border border-border-subtle px-5 data-[state=open]:border-brand-300 data-[state=open]:shadow-sm" data-testid={`${testid}-item-${i}`}>
              <AccordionTrigger className="text-left text-[16px] font-semibold hover:no-underline py-5">{q}</AccordionTrigger>
              <AccordionContent className="text-[15px] leading-[24px] text-ink-secondary pb-5">{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  );
}
