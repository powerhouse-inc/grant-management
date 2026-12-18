/**
 * A long list as a table: one line per entry with the facts a person scans
 * for, and a toggle that opens the entry's whole card under its line.
 *
 * Every entry starts closed, and a card is built only while it is open, so a
 * call with a hundred items stays light. A link that names an entry, such as
 * "Go to item", opens it through the handle's `reveal`, which also brings it
 * into view.
 */
import { Fragment, useId, useImperativeHandle, useState } from "react";
import type { ReactNode, Ref } from "react";
import { flushSync } from "react-dom";
import { ChevronRight } from "lucide-react";

export type ExpandableColumn = {
  /** Stable, for React. */
  key: string;
  /** The column's heading. */
  label: string;
  /** For a column's width or alignment, such as a narrow one for a box. */
  className?: string;
};

export type ExpandableRow = {
  /** Stable and unique in the table: the entry's own id. */
  id: string;
  /** The cells by their column's key. The toggle column's cell is the toggle's label. */
  cells: Readonly<Record<string, ReactNode>>;
  /** The whole card. Called only while the entry is open. */
  detail: () => ReactNode;
  /** An id for the entry's line, so a part of the app can name it. */
  anchor?: string;
  /** Set on the line as `data-tone`, such as `muted` for a part left out. */
  tone?: string;
};

export type ExpandableTableHandle = {
  /**
   * Opens an entry, brings it into view and gives its toggle the focus.
   * False when the table has no such entry, so the caller can go elsewhere.
   */
  reveal: (id: string) => boolean;
};

/** The open entries after a toggle: one that was open closes, one that was closed opens. */
export function toggleOpen(
  before: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> {
  const next = new Set(before);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** The open entries with one more open. The same set when it was open already. */
export function withOpen(
  before: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> {
  return before.has(id) ? before : new Set(before).add(id);
}

/**
 * The handle's `reveal`, apart from React so it can be tested: opens a known
 * entry at once, then brings its toggle into view and gives it the focus.
 */
export function revealEntry(
  id: string,
  how: {
    known: (id: string) => boolean;
    /** Opens the entry and returns once its card is on the page. */
    open: (id: string) => void;
    find: (id: string) => HTMLElement | null;
  },
): boolean {
  if (!how.known(id)) return false;
  how.open(id);
  const target = how.find(id);
  target?.scrollIntoView({ block: "start" });
  target?.focus({ preventScroll: true });
  return true;
}

type TableProps = {
  /** The id of the heading that names the table. */
  labelledBy: string;
  columns: readonly ExpandableColumn[];
  rows: readonly ExpandableRow[];
  /** Which column holds the toggle. The first, unless a box comes before it. */
  toggleColumn?: number;
  className?: string;
};

export function ExpandableTable({
  ref,
  initiallyOpen,
  ...table
}: TableProps & {
  ref?: Ref<ExpandableTableHandle>;
  /** Entries open when the table first shows, such as the one question that waits. */
  initiallyOpen?: readonly string[];
}) {
  const base = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(initiallyOpen),
  );

  useImperativeHandle(ref, () => ({
    reveal: (id) =>
      revealEntry(id, {
        known: (each) => table.rows.some((row) => row.id === each),
        // The card must be on the page before it can be brought into view.
        open: (each) =>
          flushSync(() => setOpen((before) => withOpen(before, each))),
        find: (each) => document.getElementById(toggleIdOf(base, each)),
      }),
  }));

  return (
    <ExpandableTableView
      {...table}
      base={base}
      open={open}
      onToggle={(id) => setOpen((before) => toggleOpen(before, id))}
    />
  );
}

const toggleIdOf = (base: string, id: string) => `${base}-toggle-${id}`;
const detailIdOf = (base: string, id: string) => `${base}-detail-${id}`;

/** The table as it shows, for an open set held elsewhere. No state of its own. */
export function ExpandableTableView({
  base,
  open,
  onToggle,
  labelledBy,
  columns,
  rows,
  toggleColumn = 0,
  className,
}: TableProps & {
  /** Unique on the page: the ids of the toggles and the cards start with it. */
  base: string;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <table
      className={"gm-xt" + (className ? ` ${className}` : "")}
      aria-labelledby={labelledBy}
    >
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key} scope="col" className={column.className}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const isOpen = open.has(row.id);
          const detailId = detailIdOf(base, row.id);
          return (
            <Fragment key={row.id}>
              <tr
                id={row.anchor}
                className="gm-xt-line"
                data-open={isOpen}
                data-tone={row.tone}
              >
                {columns.map((column, index) =>
                  index === toggleColumn ? (
                    <th
                      key={column.key}
                      scope="row"
                      className={
                        "gm-xt-name" +
                        (column.className ? ` ${column.className}` : "")
                      }
                    >
                      <button
                        type="button"
                        id={toggleIdOf(base, row.id)}
                        className="gm-xt-toggle"
                        aria-expanded={isOpen}
                        aria-controls={detailId}
                        onClick={() => onToggle(row.id)}
                      >
                        <ChevronRight
                          size={16}
                          aria-hidden
                          className="gm-xt-chevron"
                        />
                        <span className="gm-xt-label">
                          {row.cells[column.key]}
                        </span>
                      </button>
                    </th>
                  ) : (
                    <td key={column.key} className={column.className}>
                      {row.cells[column.key]}
                    </td>
                  ),
                )}
              </tr>
              {isOpen ? (
                <tr id={detailId} className="gm-xt-detail">
                  <td colSpan={columns.length}>{row.detail()}</td>
                </tr>
              ) : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
