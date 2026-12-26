// The tools in the panel at the top right: which there are, their order, their groups, and which tuck into ··· first
// when the panel runs short of room. Rearrange the panel by editing TABLE. Nothing else lists the tools, and no code
// changes with it.
//
//   Reorder     Move a tool's line. The panel shows the tools in the order the lines are written, row by row.
//   Regroup     Move a tool's line under another group's name. A name on a line of its own starts a new group, and the
//               first line is always a name. Each group starts on a new row, under a thin line.
//   Priority    Add `priority: 1` to a tool's line to keep it in the panel longer, or `priority: -1` to tuck it
//               sooner. A tool without one has 0. The lowest priority tucks into ··· first, and of equal priority the
//               tool last in the panel tucks first. So with no priority set anywhere, tools tuck from the end. The
//               tool that tucks last is the one that stays when the panel is at its shortest, so if Select must
//               always show, give it the highest priority once any other tool has one.
//   Rows        PANEL.maxRows is the most rows the panel takes before tools tuck into ···. It also keeps to 45 % of
//               the window's height.
//
// Settings → Layout → Toolbar lets each person reorder tools and switch them off on top of this, and Reset goes back to it. A
// person's own order counts as "the panel" in the rules above. An id is what their saved order and the code call a tool,
// so it never changes.
const TABLE: Table = [
  'write',
  { id: 'pointer', label: 'Select', key: 'V', icon: 'select', lit: true },
  { id: 'note', label: 'Note', key: 'N', icon: 'note' },
  { id: 'vnote', label: 'Vault note', key: '⌥N', icon: 'notebook', needs: 'vault' },
  { id: 'doc', label: 'Doc', key: 'D', icon: 'doc' },
  { id: 'todo', label: 'Checklist', key: 'C', icon: 'checklist' },

  'structure',
  { id: 'title', label: 'Big title', key: 'T', icon: 'title' },
  { id: 'coll', label: 'Containers', icon: 'collection', opens: 'dialog' },
  { id: 'canvas', label: 'Canvas', key: '⌥C', icon: 'canvas', aria: 'Canvas (a board inside this one)' },
  { id: 'frame', label: 'Wireframe', key: 'W', icon: 'screen', toggle: true },
  { id: 'tpl', label: 'Templates', key: '⌥T', icon: 'templates', opens: 'dialog' },

  'media',
  { id: 'link', label: 'Link', key: 'L', icon: 'link' },
  { id: 'image', label: 'Image', key: 'I', icon: 'image' },
  { id: 'audio', label: 'Voice memo', key: 'A', icon: 'mic' },
  { id: 'video', label: 'Video', key: '⇧V', icon: 'video' },
  { id: 'swatch', label: 'Colour', key: 'O', icon: 'palette' },

  'draw',
  { id: 'shape', label: 'Shapes', key: 'S', icon: 'shapes', opens: 'dialog' },
  { id: 'stamp', label: 'Stamps', key: 'E', icon: 'stamp', opens: 'dialog' },
  { id: 'pen', label: 'Pen', key: '⇧P', icon: 'pen' },
  { id: 'draw', label: 'Draw', key: 'P', icon: 'draw' },
  { id: 'icon', label: 'Icon', key: '⌥I', icon: 'star' },
];

export const PANEL = { maxRows: 8 };

// The bottom bar's order before the panel (#350, #353) put Templates in Structure. Settings saved the whole order when
// a person only switched a tool off, so this order is still saved on computers that used the bar, and kept as it is
// it splits Draw into three groups. An order saved since then is marked chosen and kept, even when it is this one.
const BAR_ORDER =
  'pointer note vnote doc todo title coll canvas frame link image audio video swatch shape stamp tpl pen draw'.split(
    ' ',
  );

type ToolLine = {
  id: string;
  /** Its name in the tooltip, Settings → Layout → Toolbar and the ··· menu. */
  label: string;
  /** The shortcut the tooltip and Settings → Layout show, in Mac symbols (⇧V, ⌥N). Windows and Linux spell them out. */
  key?: string;
  /** A name from the icon pack. */
  icon: string;
  priority?: number;
  /** What a screen reader says, when the tooltip says too little. */
  aria?: string;
  /** Lit when the app opens: the select arrow. */
  lit?: true;
  /** Tells a screen reader whether it is pressed, as it stays on while you use it. */
  toggle?: true;
  /** Inactive, with its reason in the tooltip, until this board can read a vault. */
  needs?: 'vault';
  /** What its popup is, as `aria-haspopup` says it. The button says whether it shows with `aria-expanded`. */
  opens?: 'dialog';
};
type Row = string | ToolLine;
type Table = readonly [string, ...Row[]];

type Tool = ToolLine & { readonly group: string };

type Toolbar = {
  readonly tools: readonly Tool[];
  tool(id: string): Tool | undefined;
  /** The ids of `bar` in the order they tuck into ···, always each once. `bar` is the shown tools in the order a person
   *  sees them, their own when they have one. */
  tuckOrder(bar: readonly string[]): string[];
  /** The ids of `bar` that follow a tool of another group, so each starts a row under a thin line. */
  starts(bar: readonly string[]): string[];
  /** The rows the panel takes for `bar` in `cols` columns: each run of one group's tools fills rows of its own, and
   *  ··· takes the cell after the last tool when `more`. */
  rows(bar: readonly string[], cols: number, more: boolean): number;
  /** Every id in the order the panel shows them, from a person's saved order: tools it doesn't know slot in where the
   *  table puts them, and the bar's old order counts as no order unless it was `chosen`. */
  order(saved: readonly string[], chosen: boolean): string[];
  /** What Settings saves for `order`: nothing when it is the table's, so a later change to the table reaches them. */
  saved(order: readonly string[]): string[];
};

export function toolbarOf(table: Table): Toolbar {
  const tools: Tool[] = [],
    groups = new Set<string>();
  let group = '',
    filled = true;
  for (const row of table) {
    if (typeof row === 'string') {
      if (!filled) throw new Error(`the group "${group}" has no tools`);
      if (groups.has(row)) throw new Error(`the group "${row}" is named twice`);
      groups.add(row);
      group = row;
      filled = false;
      continue;
    }
    if (tools.some(t => t.id === row.id)) throw new Error(`the tool "${row.id}" is listed twice`);
    tools.push({ ...row, group });
    filled = true;
  }
  if (!filled) throw new Error(`the group "${group}" has no tools`);
  const priorityOf = (id: string) => tools.find(t => t.id === id)?.priority ?? 0,
    groupOf = (id = '') => tools.find(t => t.id === id)?.group,
    ids = tools.map(t => t.id),
    same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k, i) => k === b[i]),
    barOrder = (saved: readonly string[]) =>
      same(
        saved.filter(k => BAR_ORDER.includes(k)),
        BAR_ORDER.filter(k => saved.includes(k)),
      ),
    startsRun = (bar: readonly string[], i: number) => i > 0 && groupOf(bar[i]) !== groupOf(bar[i - 1]);
  return {
    tools,
    tool: id => tools.find(t => t.id === id),
    // sort is stable, so reversing first makes the last of equal priority come first
    tuckOrder: bar => [...bar].reverse().sort((a, b) => priorityOf(a) - priorityOf(b)),
    starts: bar => bar.filter((_, i) => startsRun(bar, i)),
    rows: (bar, cols, more) => {
      const at = bar.flatMap((_, i) => (i === 0 || startsRun(bar, i) ? [i] : [])),
        ends = [...at.slice(1), bar.length + (more ? 1 : 0)];
      return at.reduce((n, a, k) => n + Math.ceil(((ends[k] ?? a) - a) / cols), 0);
    },
    order: (saved, chosen) => {
      const order = !chosen && barOrder(saved) ? [] : saved.filter(k => ids.includes(k));
      ids.forEach((k, i) => {
        if (!order.includes(k)) order.splice(Math.min(i, order.length), 0, k);
      });
      return order;
    },
    saved: order => (same(order, ids) ? [] : [...order]),
  };
}

export const TOOLBAR = toolbarOf(TABLE);
