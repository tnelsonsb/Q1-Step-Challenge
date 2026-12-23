"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function WeekPicker({ value, weeks }: { value: string; weeks: { value: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="field">
      <label htmlFor="week">Published week</label>
      <select id="week" value={value} aria-busy={pending} onChange={(e) => { const week = e.target.value; start(() => router.push(`/standings?week=${week}`, { scroll: false })); }}>
        {weeks.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
      </select>
    </div>
  );
}
