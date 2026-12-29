import MarketingLayout from "@/components/marketing/Layout";
import { Container } from "@/components/site/Primitives";
import { Cards, CtaRow, Details, PageHero, Paras, Section, Table, usePageMeta } from "@/components/site/Blocks";
import { PAGES_V2 } from "@/data/website.v2";
import { titleCase } from "@/lib/titleCase";

function Block({ b }) {
  if (b.type === "cards") return <Cards items={b.items} cols={b.items.length > 3 ? 3 : 2} />;
  if (b.type === "table") return <Table head={b.head} rows={b.rows} />;
  if (b.type === "faq") return <Details items={b.items} testid="copy-faq" />;
  if (b.type === "list") return <><h2 className="font-display font-bold text-[26px]">{titleCase(b.title)}</h2><ul className="mt-4 space-y-2 list-disc pl-5 text-[16.5px] text-ink-secondary">{b.items.map((l) => <li key={l}>{l}</li>)}</ul></>;
  return <Paras paras={b.paras} />;
}

// Approved policy text, kept as written below the summary.
function Legal({ title, blocks }) {
  return (
    <section className="py-12 md:py-16 bg-surface-sunken" data-testid="copy-legal">
      <Container className="max-w-[860px]">
        <h2 className="font-display font-bold text-[26px]">{titleCase(title)}</h2>
        <div className="mt-6 space-y-8">{blocks.map((b) => <div key={b.title}><h3 className="font-semibold text-[19px]">{titleCase(b.title)}</h3>{(Array.isArray(b.text) ? b.text : [b.text]).map((t) => <p key={t.slice(0, 24)} className="mt-2 text-[16px] leading-[26px] text-ink-secondary">{t}</p>)}</div>)}</div>
      </Container>
    </section>
  );
}

export default function CopyPage({ page, path, legal, legalTitle = "Full Policy", children }) {
  const p = PAGES_V2[page];
  usePageMeta(path || `/${page}`);
  return (
    <MarketingLayout>
      <PageHero testid={`${page}-page`} h1={p.h1} lede={p.lede} />
      {(p.blocks.length > 0 || p.ctas.length > 0) && (
        <Section id={`${page}-body`} testid={`${page}-body`}>
          <div className="space-y-10">{p.blocks.map((b, i) => <Block key={i} b={b} />)}</div>
          {p.ctas.length > 0 && <CtaRow ctas={p.ctas} testid={`${page}-cta`} />}
        </Section>
      )}
      {children}
      {legal && <Legal title={legalTitle} blocks={legal} />}
    </MarketingLayout>
  );
}
