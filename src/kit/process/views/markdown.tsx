import { heading, table, tableBox, td, th } from './look.ts';
import { type Block, readMarkdown } from './readMarkdown.ts';

// Draws the markdown that specOf writes as React elements, so the text of a flow can never become markup.

function Part({ block }: { block: Block }) {
  switch (block.kind) {
    case 'heading':
      return block.level === 1 ? (
        <h2 className="m-0 text-xl font-bold">{block.text}</h2>
      ) : (
        <h3 className={`${heading} mb-0 mt-3`}>{block.text}</h3>
      );
    case 'paragraph':
      return <p className="m-0 text-[13px] leading-[19px]">{block.text}</p>;
    case 'list': {
      const items = block.items.map((item, i) => (
        <li key={`${i}:${item.text}`}>
          {item.text}
          {item.more.map(line => (
            <span key={line} className="block text-slate-600">
              {line}
            </span>
          ))}
        </li>
      ));
      return <ul className="m-0 grid list-disc gap-1 pl-5 text-[13px] leading-[19px]">{items}</ul>;
    }
    case 'table': {
      const head = block.head.map((c, i) => (
        <th key={`${i}:${c}`} scope="col" className={th}>
          {c}
        </th>
      ));
      const rows = block.rows.map((row, r) => (
        <tr key={`${r}:${row.join('|')}`}>
          {row.map((c, i) => (
            <td key={`${i}:${c}`} className={td}>
              {c}
            </td>
          ))}
        </tr>
      ));
      return (
        <div className={tableBox}>
          <table className={table}>
            <thead>
              <tr>{head}</tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        </div>
      );
    }
    default: {
      const unhandled: never = block;
      return unhandled;
    }
  }
}

export function Markdown({ text }: { text: string }) {
  const parts = readMarkdown(text).map((block, i) => <Part key={`${i}:${block.kind}`} block={block} />);
  return <div className="grid gap-2.5">{parts}</div>;
}
