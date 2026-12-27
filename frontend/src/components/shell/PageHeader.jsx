import { Link } from "react-router-dom";
import { titleCase } from "@/lib/titleCase";

/** Page template: breadcrumb (below level 2 only), title, one primary action, context line, controls. */
export default function PageHeader({ title, context, action, crumbs, controls, testid = "page-header" }) {
  return (
    <div className="mb-6" data-testid={testid}>
      {crumbs?.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-2 text-[13px] text-ink-muted">
          <ol className="flex flex-wrap items-center gap-1">
            {crumbs.map((c, i) => (
              <li key={c.label} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden="true">/</span>}
                {c.to ? <Link to={c.to} className="hover:text-ink underline-offset-2 hover:underline">{c.label}</Link> : <span aria-current="page" className="text-ink">{c.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1 min-w-0">
          <h1 className="page-title">{titleCase(title)}</h1>
          {context && <p className="context-line mt-1" data-testid={`${testid}-context`}>{context}</p>}
        </div>
        {action}
      </div>
      {controls && <div className="mt-4 flex flex-wrap items-center gap-2">{controls}</div>}
    </div>
  );
}
