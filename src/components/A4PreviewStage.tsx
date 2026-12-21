import { ReactNode, useEffect, useRef, useState } from 'react';

interface A4PreviewStageProps {
  children: ReactNode;
}

const A4_WIDTH = 794;

/**
 * Scales an authentic 794px A4 report down smoothly so the entire page
 * (both full width AND full height) is visible at a glance on mobile and desktop.
 * The inner content keeps its natural 794px layout with no transform on the capture node.
 */
export function A4PreviewStage({ children }: A4PreviewStageProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ scale: 1, height: 1123 });

  useEffect(() => {
    const outer = outerRef.current;
    const sheet = sheetRef.current;
    if (!outer || !sheet) return;

    const recalc = () => {
      const availW = Math.max(200, outer.clientWidth - 20);
      const availH = Math.max(260, outer.clientHeight - 20);
      const naturalH = Math.max(sheet.scrollHeight, 600);
      const scaleW = availW / A4_WIDTH;
      const scaleH = availH / naturalH;
      const nextScale = Math.min(1, scaleW, scaleH);
      setDims({ scale: nextScale, height: naturalH });
    };

    recalc();

    const ro = new ResizeObserver(recalc);
    ro.observe(outer);
    ro.observe(sheet);
    return () => ro.disconnect();
  }, [children]);

  const scaledWidth = A4_WIDTH * dims.scale;
  const scaledHeight = dims.height * dims.scale;

  return (
    <div
      ref={outerRef}
      className="flex flex-1 items-center justify-center overflow-auto bg-[#F1F3EC] p-2.5 sm:p-4"
    >
      <div
        className="relative shrink-0 overflow-hidden rounded-lg bg-white shadow-lg"
        style={{ width: `${scaledWidth}px`, height: `${scaledHeight}px` }}
      >
        <div
          ref={sheetRef}
          className="a4-paper"
          style={{
            width: `${A4_WIDTH}px`,
            transform: `scale(${dims.scale})`,
            transformOrigin: 'top left',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
