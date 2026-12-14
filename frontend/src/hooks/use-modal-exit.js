// หน่วงการปิด popup ให้อนิเมชันขาออกเล่นจบก่อน (คู่กับ data-anim / data-closing ใน common.css)
import { useCallback, useEffect, useRef, useState } from "react";

const EXIT_MS = 180;

export default function useModalExit(onClose) {
  const [closing, setClosing] = useState(false);
  const timer = useRef(null);
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  useEffect(() => () => { clearTimeout(timer.current); timer.current = null; }, []);

  const close = useCallback(() => {
    if (timer.current) return;
    setClosing(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setClosing(false);
      latest.current();
    }, EXIT_MS);
  }, []);

  return [closing, close];
}
