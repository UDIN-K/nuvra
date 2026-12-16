import React, { useEffect, useRef, useState } from 'react';
import type katexType from 'katex';

type KatexModule = typeof katexType;

let cachedKatex: KatexModule | null = null;
let katexPromise: Promise<KatexModule> | null = null;

function loadKatex(): Promise<KatexModule> {
  if (cachedKatex) return Promise.resolve(cachedKatex);
  if (!katexPromise) {
    katexPromise = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ]).then(([mod]) => {
      const instance = mod.default || mod;
      cachedKatex = instance;
      return instance;
    });
  }
  return katexPromise;
}

interface MathFormulaProps {
  tex: string;
  displayMode?: boolean;
}

export const MathFormula: React.FC<MathFormulaProps> = ({
  tex,
  displayMode = false,
}) => {
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    let active = true;
    const trimmed = tex.trim();
    if (!trimmed) {
      setRendered(false);
      return;
    }

    const renderWith = (katex: KatexModule) => {
      const el = containerRef.current;
      if (!active || !el) return;
      try {
        katex.render(trimmed, el, {
          displayMode,
          throwOnError: false,
          strict: 'ignore',
          trust: false,
          maxExpand: 200,
          maxSize: 10,
        });
        setRendered(true);
      } catch {
        setRendered(false);
      }
    };

    if (cachedKatex) {
      renderWith(cachedKatex);
    } else {
      loadKatex()
        .then(renderWith)
        .catch(() => {
          if (active) setRendered(false);
        });
    }

    return () => {
      active = false;
    };
  }, [tex, displayMode]);

  if (displayMode) {
    return (
      <span className="my-2 block overflow-x-auto rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-4 py-3 text-center text-zinc-950 dark:border-zinc-800/80 dark:bg-zinc-900/40 dark:text-zinc-50">
        <span ref={containerRef} className={rendered ? 'inline-block max-w-full' : 'hidden'} />
        {!rendered && (
          <code className="font-mono text-[13px] whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
            {tex}
          </code>
        )}
      </span>
    );
  }

  return (
    <>
      <span
        ref={containerRef}
        className={rendered ? 'mx-0.5 inline-block align-baseline text-zinc-950 dark:text-zinc-50' : 'hidden'}
      />
      {!rendered && (
        <code className="rounded bg-zinc-200/60 px-1 py-0.5 font-mono text-[13px] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
          {tex}
        </code>
      )}
    </>
  );
};
