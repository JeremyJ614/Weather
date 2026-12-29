import { useCallback, useEffect, useRef } from "react";

/**
 * The phone's Back button walks back through a flow one screen at a time instead of leaving the
 * page. Each step forward is one entry in the browser's history; `back` is for the flow's own
 * Back button, so the two never disagree.
 */
export function useBackSteps(step: number, show: (n: number) => void) {
  const at = useRef(step);
  const first = useRef(step);
  const deep = useRef(0);
  useEffect(() => {
    if (step > at.current) {
      deep.current++;
      history.pushState({ flowStep: step, flowDeep: deep.current }, "");
    }
    at.current = step;
  }, [step]);
  useEffect(() => {
    const pop = (e: PopStateEvent) => {
      const was = deep.current;
      deep.current = Number(e.state?.flowDeep ?? 0);
      if (!was && !deep.current) return;
      at.current = Number(e.state?.flowStep ?? first.current);
      show(at.current);
    };
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, [show]);
  return useCallback(() => {
    if (deep.current > 0) history.back();
    else show(Math.max(0, at.current - 1));
  }, [show]);
}
