import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  ExpandableTable,
  ExpandableTableView,
  revealEntry,
  toggleOpen,
  withOpen,
  type ExpandableRow,
} from "../ExpandableTable.js";

const columns = [
  { key: "item", label: "Item" },
  { key: "state", label: "State", className: "gm-xt-fit" },
];

function rowsWith(detail = vi.fn((id: string) => <p>Card {id}</p>)) {
  const rows: ExpandableRow[] = ["a", "b", "c"].map((id) => ({
    id,
    anchor: `line-${id}`,
    cells: { item: `Item ${id}`, state: `State ${id}` },
    detail: () => detail(id),
  }));
  return { rows, detail };
}

/** Every element in a tree that a stateless component returned. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elements(props.children)];
}

describe("the expandable table", () => {
  it("is a table named by its heading, with column and row headers", () => {
    const { rows } = rowsWith();
    const html = renderToStaticMarkup(
      <ExpandableTable labelledBy="heading" columns={columns} rows={rows} />,
    );
    expect(html).toMatch(/^<table class="gm-xt" aria-labelledby="heading">/);
    expect(html).toContain('<th scope="col">Item</th>');
    expect(html).toContain('<th scope="col" class="gm-xt-fit">State</th>');
    expect(html.match(/<th scope="row" class="gm-xt-name">/g)).toHaveLength(3);
    expect(html).toContain('<tr id="line-b" class="gm-xt-line"');
  });

  it("starts closed and builds no card until one is opened", () => {
    const { rows, detail } = rowsWith();
    const html = renderToStaticMarkup(
      <ExpandableTable labelledBy="heading" columns={columns} rows={rows} />,
    );
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(3);
    expect(html).not.toContain('aria-expanded="true"');
    expect(html).not.toContain("gm-xt-detail");
    expect(detail).not.toHaveBeenCalled();
  });

  it("opens the entries named at first, and only those", () => {
    const { rows, detail } = rowsWith();
    const html = renderToStaticMarkup(
      <ExpandableTable
        labelledBy="heading"
        columns={columns}
        rows={rows}
        initiallyOpen={["b"]}
      />,
    );
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(detail).toHaveBeenCalledTimes(1);
    expect(detail).toHaveBeenCalledWith("b");
    // The open toggle controls the row that holds the card, under its line.
    const controls = /aria-expanded="true" aria-controls="([^"]+)"/.exec(
      html,
    )?.[1];
    expect(controls).toBeDefined();
    expect(html).toContain(
      `<tr id="${controls}" class="gm-xt-detail"><td colSpan="2"><p>Card b</p></td></tr>`,
    );
    expect(html.indexOf('id="line-b"')).toBeLessThan(
      html.indexOf(`id="${controls}"`),
    );
  });

  it("points every closed toggle at the card it would open", () => {
    const { rows } = rowsWith();
    const html = renderToStaticMarkup(
      <ExpandableTableView
        base="t"
        open={new Set()}
        onToggle={() => undefined}
        labelledBy="heading"
        columns={columns}
        rows={rows}
      />,
    );
    expect(html).toContain(
      '<button type="button" id="t-toggle-a" class="gm-xt-toggle" aria-expanded="false" aria-controls="t-detail-a">',
    );
  });

  it("puts the toggle in the column named, after a box", () => {
    const { rows } = rowsWith();
    const html = renderToStaticMarkup(
      <ExpandableTableView
        base="t"
        open={new Set(["a"])}
        onToggle={() => undefined}
        labelledBy="heading"
        columns={[{ key: "box", label: "Send" }, ...columns]}
        rows={rows.map((row) => ({
          ...row,
          cells: { box: "[ ]", ...row.cells },
          tone: row.id === "c" ? "muted" : undefined,
        }))}
        toggleColumn={1}
      />,
    );
    expect(html).toContain('<td>[ ]</td><th scope="row" class="gm-xt-name">');
    expect(html).toContain('<td colSpan="3">');
    expect(html).toContain('data-tone="muted"');
  });

  it("toggles the entry its button belongs to", () => {
    const { rows } = rowsWith();
    const onToggle = vi.fn();
    const tree = ExpandableTableView({
      base: "t",
      open: new Set(["b"]),
      onToggle,
      labelledBy: "heading",
      columns,
      rows,
    });
    const buttons = elements(tree).filter((each) => each.type === "button");
    expect(buttons.map((each) => (each.props as { id: string }).id)).toEqual([
      "t-toggle-a",
      "t-toggle-b",
      "t-toggle-c",
    ]);
    const expanded = buttons.map(
      (each) => (each.props as { "aria-expanded": boolean })["aria-expanded"],
    );
    expect(expanded).toEqual([false, true, false]);
    (buttons[2].props as { onClick: () => void }).onClick();
    expect(onToggle).toHaveBeenCalledWith("c");
  });
});

describe("the open entries", () => {
  it("open an entry on its toggle and close it on the next", () => {
    const none = new Set<string>();
    const opened = toggleOpen(none, "a");
    expect([...opened]).toEqual(["a"]);
    expect([...toggleOpen(opened, "a")]).toEqual([]);
    expect(none.size).toBe(0);
  });

  it("keep the same set when a link opens an entry already open", () => {
    const open = new Set(["a"]);
    expect(withOpen(open, "a")).toBe(open);
    expect([...withOpen(open, "b")]).toEqual(["a", "b"]);
    expect([...open]).toEqual(["a"]);
  });
});

describe("a link to one entry", () => {
  const target = () => ({ scrollIntoView: vi.fn(), focus: vi.fn() });

  it("opens it, brings its line into view and gives its toggle the focus", () => {
    const toggle = target();
    const open = vi.fn();
    const shown = revealEntry("b", {
      known: (id) => id === "b",
      open,
      find: () => toggle as unknown as HTMLElement,
    });
    expect(shown).toBe(true);
    expect(open).toHaveBeenCalledWith("b");
    expect(toggle.scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    expect(toggle.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(open.mock.invocationCallOrder[0]).toBeLessThan(
      toggle.scrollIntoView.mock.invocationCallOrder[0],
    );
  });

  it("says so when the table has no such entry, and opens nothing", () => {
    const open = vi.fn();
    const find = vi.fn();
    expect(revealEntry("x", { known: () => false, open, find })).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(find).not.toHaveBeenCalled();
  });

  it("still opens it when its line can't be found to scroll to", () => {
    const open = vi.fn();
    expect(
      revealEntry("a", { known: () => true, open, find: () => null }),
    ).toBe(true);
    expect(open).toHaveBeenCalledWith("a");
  });
});
