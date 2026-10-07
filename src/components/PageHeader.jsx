// The one page title block for every app page: title, optional subtitle, and
// the page's actions (primary "+ Add …" button, admin tools) on the right.
// Pages used to hand-build this four different ways — different title sizes,
// and the main button sometimes in the header, sometimes in a filter row, once
// at the left of a toolbar. Styling lives in index.css (.page-header*).
export default function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header page-header-row">
      <div className="page-header-text">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
