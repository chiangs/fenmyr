import type { ReactNode } from 'react';

// The column beside Simulate: the changes being tried above What this assumes, as one column so that the results keep the rest of
// the width however many of the two are showing. Below 880 px it goes under the results. Each panel keeps its own look and only
// takes the column's width and a line between them.
export function SimSide({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full flex-none flex-col border-t border-slate-300 bg-slate-50 min-[880px]:w-[300px] min-[880px]:border-l min-[880px]:border-t-0 [&>aside+aside]:border-t [&>aside]:w-full [&>aside]:max-w-none [&>aside]:border-l-0 [&>aside]:border-t-0 [&>aside+aside]:border-slate-300">
      {children}
    </div>
  );
}
