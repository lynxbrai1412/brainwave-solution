"use client"

import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"

const shortWeek = (iso: string) => {
  const [, m, d] = iso.split("-")
  return `${Number(d)}/${Number(m)}`
}

const trendConfig = {
  attendance: { label: "Attendance %", color: "var(--chart-1)" },
  fill: { label: "Fill rate %", color: "var(--chart-2)" },
} satisfies ChartConfig

export function TrendChart({ data }: { data: { week: string; fill: number | null; attendance: number | null }[] }) {
  return (
    <ChartContainer config={trendConfig} className="aspect-auto h-64 w-full">
      <LineChart data={data} margin={{ left: 0, right: 12, top: 8 }} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="week" tickFormatter={shortWeek} tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} width={40} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => `Week of ${shortWeek(String(l))}`} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Line dataKey="attendance" type="monotone" stroke="var(--color-attendance)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
        <Line dataKey="fill" type="monotone" stroke="var(--color-fill)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
      </LineChart>
    </ChartContainer>
  )
}

const cashConfig = {
  invoiced: { label: "Invoiced £", color: "var(--chart-3)" },
  collected: { label: "Net collected £", color: "var(--chart-1)" },
} satisfies ChartConfig

export function CashChart({ data }: { data: { week: string; invoiced: number; collected: number }[] }) {
  return (
    <ChartContainer config={cashConfig} className="aspect-auto h-64 w-full">
      <BarChart data={data} margin={{ left: 0, right: 12, top: 8 }} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="week" tickFormatter={shortWeek} tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickFormatter={(v) => `£${v}`} tickLine={false} axisLine={false} width={52} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => `Week of ${shortWeek(String(l))}`} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="invoiced" fill="var(--color-invoiced)" radius={4} />
        <Bar dataKey="collected" fill="var(--color-collected)" radius={4} />
      </BarChart>
    </ChartContainer>
  )
}

const occConfig = { avgSeats: { label: "Avg seats filled (of 4)", color: "var(--chart-2)" } } satisfies ChartConfig

export function OccupancyChart({ data }: { data: { group: string; avgSeats: number; sessions: number }[] }) {
  return (
    <ChartContainer config={occConfig} className="aspect-auto w-full" style={{ height: Math.max(160, data.length * 36 + 40) }}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }} accessibilityLayer>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" domain={[0, 4]} ticks={[0, 1, 2, 3, 4]} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="group" width={150} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="avgSeats" fill="var(--color-avgSeats)" radius={4} />
      </BarChart>
    </ChartContainer>
  )
}
