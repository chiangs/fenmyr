import type { Try } from '../engine/tries.ts';
import { button, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';
import type { Saving } from './timeWords.ts';

// What would save a case the most, each with a button that tries the very change its saving was worked out with, so the new
// total is the old one less the saving. A hold-up with no change to try (a slow step) has an empty cell. Below a phone's
// width the button sits under the row's words, not in a fourth column squeezed beside them.
export function Savings({ savings, onTry }: { savings: Saving[]; onTry: (t: Try) => void }) {
  const rows = savings.map((s, i) => <Row key={`${i}:${s.what}`} saving={s} onTry={onTry} />);
  return (
    <section className="grid gap-2">
      <h3 className={heading}>What would save the most</h3>
      <div className={tableBox}>
        <table className={table}>
          <thead>
            <tr>
              <th scope="col" className={th}>
                What held it up
              </th>
              <th scope="col" className={th}>
                What happened
              </th>
              <th scope="col" className={`${th} whitespace-nowrap text-right`}>
                Without it
              </th>
              <th scope="col" className={`${th} hidden whitespace-nowrap sm:table-cell`}>
                Try it
              </th>
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
      <p className={`m-0 text-xs ${muted}`}>
        Each is worked out by running the case again without it. Savings overlap, so they don’t add up.
      </p>
    </section>
  );
}

function Row({ saving, onTry }: { saving: Saving; onTry: (t: Try) => void }) {
  const { fix } = saving;
  const press = (
    <button
      type="button"
      aria-label={fix?.name}
      onClick={() => fix && onTry(fix.try)}
      className={`${button} whitespace-nowrap`}
    >
      {fix?.label}
    </button>
  );
  return (
    <tr>
      <th scope="row" className={rowHead}>
        {saving.what}
      </th>
      <td className={`${td} text-slate-700`}>
        {saving.happened}
        {fix && <div className="mt-2 sm:hidden">{press}</div>}
      </td>
      <td className={`${td} whitespace-nowrap text-right font-bold`}>{saving.saves}</td>
      <td className={`${td} hidden sm:table-cell`}>{fix && press}</td>
    </tr>
  );
}
