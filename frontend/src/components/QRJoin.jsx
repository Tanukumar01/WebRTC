import React from 'react';

export default function QRJoin({ joinUrl }) {
	return (
		<div className="space-y-1 text-sm">
			<div className="text-slate-400">Phone join URL:</div>
			<a className="break-all text-emerald-400 hover:underline" href={joinUrl} target="_blank" rel="noreferrer">{joinUrl}</a>
		</div>
	);
}


