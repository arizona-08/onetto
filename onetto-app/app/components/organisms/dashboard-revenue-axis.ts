import { useEffect, useState } from "react";

export function getRevenueAxisMax(maximumAmount: number) {
  return Math.ceil((Math.max(0, maximumAmount) + 1000) / 1000) * 1000;
}

export function useRevenueChartDisplay() {
  const [monthCount, setMonthCount] = useState(3);

  useEffect(() => {
    function updateMonthCount() {
      const width = window.innerWidth;
      setMonthCount(width < 480 ? 3 : width < 768 ? 4 : width < 1200 ? 5 : 6);
    }

    updateMonthCount();
    window.addEventListener("resize", updateMonthCount);
    return () => window.removeEventListener("resize", updateMonthCount);
  }, []);

  return { monthCount, tickCount: monthCount + 2 };
}
