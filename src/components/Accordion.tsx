import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';

export interface AccordionItem {
  id?: string;
  question: string;
  answer: string;
}

export interface AccordionProps {
  items: AccordionItem[];
  /** Apply dir="auto" for admin-entered content that may differ from UI locale. */
  autoDirection?: boolean;
  className?: string;
}

/**
 * Accessible single-open accordion supporting aria-expanded, aria-controls,
 * region landmarks, and ArrowUp/ArrowDown/Home/End keyboard navigation.
 */
export function Accordion({
  items,
  autoDirection = false,
  className = '',
}: AccordionProps) {
  const baseId = useId();
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleToggle = (index: number) => {
    setOpenIndex((prev) => (prev === index ? null : index));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = items.length;
    if (count === 0) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') {
      nextIndex = (index + 1) % count;
    } else if (event.key === 'ArrowUp') {
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = count - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  const dirAttr = autoDirection ? 'auto' : undefined;

  return (
    <div
      className={[
        'divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {items.map((item, index) => {
        const isOpen = openIndex === index;
        const headerId = `${baseId}-header-${index}`;
        const panelId = `${baseId}-panel-${index}`;
        const itemKey = item.id ?? `${index}-${item.question.slice(0, 24)}`;

        return (
          <div key={itemKey}>
            <h3 className="m-0">
              <button
                ref={(el) => {
                  buttonRefs.current[index] = el;
                }}
                id={headerId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => handleToggle(index)}
                onKeyDown={(e) => handleKeyDown(e, index)}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5 text-start font-display text-base sm:text-lg font-semibold text-slate-900 hover:bg-slate-50/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-700"
              >
                <span dir={dirAttr} className="leading-snug">
                  {item.question}
                </span>
                <ChevronDown
                  className={[
                    'h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200',
                    isOpen ? 'rotate-180 text-brand-700' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-hidden="true"
                />
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={headerId}
              hidden={!isOpen}
              className="px-5 pb-5 sm:px-6 sm:pb-6"
            >
              <p
                dir={dirAttr}
                className="text-sm sm:text-[15px] text-slate-600 leading-relaxed whitespace-pre-line text-start"
              >
                {item.answer}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
