"use client";

import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

export default function ReadinessChart({ data }: { data: { date: string; readiness: number; ats: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
        <CartesianGrid stroke="#e8e8e3" vertical={false} />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#5e616a" }} tickLine={false} axisLine={{ stroke: "#c3c3bb" }} />
        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#5e616a" }} tickLine={false} axisLine={false} />
        <Tooltip
          contentStyle={{ background: "#ffffff", borderRadius: 8, border: "1px solid #e1e1db", color: "#16171b", fontSize: 12, boxShadow: "0 8px 20px -6px rgb(22 23 27 / 0.14)" }}
          labelStyle={{ color: "#5e616a", fontSize: 11 }}
          itemStyle={{ color: "#16171b" }}
        />
        <Line type="linear" dataKey="readiness" name="Readiness" stroke="#16171b" strokeWidth={2} dot={{ r: 4, fill: "#ffe14d", stroke: "#16171b", strokeWidth: 1.5 }} activeDot={{ r: 6 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
