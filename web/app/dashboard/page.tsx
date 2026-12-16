"use client";

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { StatCard } from '@/components/ui/StatCard';
import { Card } from '@/components/ui/Card';
import { apiFetch } from '@/lib/api';
import { formatCurrency, formatDate } from '@/utils/format';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';

interface DashboardSummary {
  userCount: number;
  lawyerCount: number;
  clientCount: number;
  openCases: number;
  activeCases: number;
  closedCases: number;
  revenueTotal: number;
  pendingReports: number;
  recentActivity: Array<{ id: string; title: string; timestamp: number }>;
  lawyerPerformance: Array<{ name: string; value: number }>;
}

export default function DashboardPage() {
  const { data, isLoading, isError, refetch } = useQuery<DashboardSummary>({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiFetch('/api/dashboard'),
  });

  return (
    <PageShell title="Overview">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard title="Users" value={data ? String(data.userCount) : '—'} />
          <StatCard title="Lawyers" value={data ? String(data.lawyerCount) : '—'} />
          <StatCard title="Open cases" value={data ? String(data.openCases) : '—'} />
          <StatCard title="Credit sales" value={data ? formatCurrency(data.revenueTotal) : '—'} />
          <Link href="/reports" className="block rounded-xl border border-slate-800 bg-slate-900 p-3 transition hover:border-slate-700"><p className="text-sm font-medium text-slate-400">Reports waiting</p><p className="mt-1 text-2xl font-semibold text-white">{data ? data.pendingReports : '—'}</p></Link>
        </div>

        {isError && <p role="alert" className="rounded-lg border border-rose-900/50 bg-rose-950/30 p-3 text-sm text-rose-200">Could not load the overview. <button className="underline" onClick={() => void refetch()}>Try again</button></p>}

        <div className="grid gap-3 xl:grid-cols-[1.2fr_0.8fr]">
          <Card title="Cases by status">
            {isLoading ? <div className="h-56 animate-pulse rounded-lg bg-slate-950" /> : <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={[{ name: 'Open', value: data?.openCases ?? 0 }, { name: 'In progress', value: data?.activeCases ?? 0 }, { name: 'Closed', value: data?.closedCases ?? 0 }]} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={88} innerRadius={48} paddingAngle={3}>
                  {['#2563eb', '#22c55e', '#f97316'].map((color, index) => <Cell key={index} fill={color} />)}
                </Pie>
                <Tooltip formatter={(value: number) => `${value} cases`} />
              </PieChart>
            </ResponsiveContainer>}
          </Card>

          <Card title="Lawyer case totals">
            {isLoading ? <div className="h-56 animate-pulse rounded-lg bg-slate-950" /> : data?.lawyerPerformance.length ? <div className="space-y-2">
              {data.lawyerPerformance.map((item) => <div key={item.name} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2.5"><span className="truncate text-sm text-slate-200">{item.name}</span><span className="shrink-0 text-xs text-slate-400">{item.value} resolved</span></div>)}
            </div> : <p className="text-sm text-slate-400">No lawyer case totals yet.</p>}
          </Card>
        </div>

        <Card title="Recent admin activity">
          {isLoading ? <div className="h-36 animate-pulse rounded-lg bg-slate-950" /> : data?.recentActivity.length ? <div className="divide-y divide-slate-800">
            {data.recentActivity.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0"><p className="text-sm text-slate-200">{item.title}</p><p className="text-xs text-slate-500">{formatDate(item.timestamp)}</p></div>)}
          </div> : <p className="text-sm text-slate-400">No recent activity.</p>}
        </Card>
      </div>
    </PageShell>
  );
}
