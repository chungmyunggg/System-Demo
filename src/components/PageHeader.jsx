import IconTile from "./IconTile";

// Large-title page header (design.md §4). Optional app-icon tile beside the title.
export default function PageHeader({ title, description, actions, icon, tone }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        {icon && <IconTile icon={icon} tone={tone} size="md" />}
        <div>
          <h1 className="text-large-title text-label">{title}</h1>
          {description && <p className="mt-1 text-callout text-label-2">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
