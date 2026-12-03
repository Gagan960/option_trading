'use client';

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PayoffPoint } from '@/lib/types';

function formatRupees(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}₹${Math.abs(value).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;
}

export function PayoffChart({
  data,
  spot,
  breakevens,
}: {
  data: PayoffPoint[];
  spot: number;
  breakevens: number[];
}) {
  const hasTodayCurve = data.some((d) => d.todayPnl !== null);

  return (
    <div className="h-[360px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 16, right: 24, left: 16, bottom: 12 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            dataKey="spot"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => v.toLocaleString('en-IN')}
            tick={{ fontSize: 12, fill: '#475569' }}
          />
          <YAxis
            tickFormatter={(v: number) => formatRupees(v)}
            tick={{ fontSize: 12, fill: '#475569' }}
            width={88}
          />
          <Tooltip
            formatter={(value, name) => {
              if (typeof value !== 'number') return ['—', String(name)];
              return [
                formatRupees(value),
                name === 'expiryPnl' ? 'Expiry P&L' : 'P&L Today (BS)',
              ];
            }}
            labelFormatter={(label) =>
              `Spot: ${Number(label).toLocaleString('en-IN')}`
            }
            contentStyle={{
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
            }}
          />
          <Legend
            formatter={(value: string) =>
              value === 'expiryPnl' ? 'Expiry P&L' : 'P&L Today (Black-Scholes)'
            }
          />
          <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.5} />
          <ReferenceLine
            x={spot}
            stroke="#0284c7"
            strokeDasharray="4 4"
            label={{
              value: `Spot ${spot}`,
              position: 'top',
              fill: '#0284c7',
              fontSize: 11,
            }}
          />
          {breakevens.map((be) => (
            <ReferenceLine
              key={be}
              x={be}
              stroke="#7c3aed"
              strokeDasharray="2 3"
              label={{
                value: `BE ${be.toFixed(0)}`,
                position: 'insideBottomRight',
                fill: '#7c3aed',
                fontSize: 11,
              }}
            />
          ))}
          <Line
            type="linear"
            dataKey="expiryPnl"
            stroke="#059669"
            strokeWidth={2.5}
            dot={false}
            isAnimationActive={false}
          />
          {hasTodayCurve && (
            <Line
              type="monotone"
              dataKey="todayPnl"
              stroke="#d97706"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
