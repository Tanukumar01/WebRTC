import React from 'react';

export default function MetricsPanel({ fps, latency }) {
	const Item = ({ label, value }) => (
		<div className="flex items-center justify-between border-b border-slate-800 py-1 text-sm">
			<span className="text-slate-400">{label}</span>
			<span className="font-mono">{value}</span>
		</div>
	);
	return (
		<div className="space-y-1">
			<Item label="FPS" value={fps} />
			<Item label="E2E P50" value={`${latency.e2eP50} ms`} />
			<Item label="E2E P95" value={`${latency.e2eP95} ms`} />
			<Item label="Server P50" value={`${latency.serverP50} ms`} />
			<Item label="Net P50" value={`${latency.netP50} ms`} />
		</div>
	);
}


