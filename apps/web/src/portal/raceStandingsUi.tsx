import type { ReactNode } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export function StandingsControls({
  query,
  filter,
  sort,
  order,
  options,
  children,
}: {
  query: string;
  filter: (value: string) => void;
  sort: string;
  order: (value: string) => void;
  options: readonly (readonly [string, string])[];
  children?: ReactNode;
}) {
  return (
    <div className="standings-controls">
      <div className="standings-search">
        <Search size={18} aria-hidden />
        <input
          type="search"
          aria-label="筛选队伍"
          placeholder="搜队伍"
          value={query}
          onChange={(event) => filter(event.target.value)}
        />
        {query && (
          <button
            type="button"
            aria-label="清除筛选"
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.currentTarget.parentElement?.querySelector('input')?.focus();
              filter('');
            }}
          >
            <X size={17} aria-hidden />
          </button>
        )}
      </div>
      {options.length > 0 && (
        <label className="standings-sort">
          <select aria-label="排序" value={sort} onChange={(event) => order(event.target.value)}>
            {options.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown size={17} aria-hidden />
        </label>
      )}
      {children}
    </div>
  );
}

export function StandingsHelp({ label = '说明', children }: { label?: string; children: ReactNode }) {
  return (
    <details
      className="standings-help"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          event.currentTarget.open = false;
      }}
    >
      <summary>
        {label}
        <ChevronDown size={15} aria-hidden />
      </summary>
      <div>{children}</div>
    </details>
  );
}

export function StandingsTeam({
  id,
  name,
  expanded,
  controls,
  toggle,
}: {
  id: number;
  name?: string;
  expanded: boolean;
  controls: string;
  toggle: () => void;
}) {
  return (
    <button
      type="button"
      className="standings-team"
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={toggle}
    >
      <span>
        <b>#{id}</b>
        {name && <span> {name}</span>}
      </span>
      <ChevronDown size={16} aria-hidden />
    </button>
  );
}
