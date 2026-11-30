import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';

/** Datos de GET /api/solicitudes/admin/analitica. */
export interface Analitica {
  generadoEn: string;
  meses: number;
  kpis: Record<string, number | null>;
  serieMensual: { mes: string; solicitudes: number; completadas: number; canceladas: number; volumen: number; nuevosUsuarios: number }[];
  porEstado: { estado: string; etiqueta: string; grupo: string; cantidad: number }[];
  topProveedores: { idProveedor: number; razonSocial: string; solicitudes: number; volumen: number; calificacion: number | null }[];
  categorias: { categoria: string; volumen: number; unidades: number }[];
  evaluaciones: {
    total: number; promedio: number | null; tasaEvaluacion: number;
    dimensiones: Record<'servicio' | 'calidad' | 'tiempo' | 'comunicacion', number | null>;
    distribucion: { estrellas: number; cantidad: number }[];
    recientes: { idSolicitud: number; proveedor: string; promedio: number; comentario: string | null; fecha: string }[];
  };
  reclamos: Record<string, number>;
}

export const monthLabel = (ym: string, long = false) => {
  const [y, m] = ym.split('-').map(Number);
  const names = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const longNames = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
  return long ? `${longNames[(m || 1) - 1]} ${y}` : names[(m || 1) - 1];
};

const n = (v: unknown) => Number(v || 0).toLocaleString('es-PE');
const soles = (v: unknown, d = 2) => `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stamp = () => new Date().toISOString().slice(0, 10);

// Paleta clara (el PDF se imprime sobre blanco).
const V1 = '#257de0', V2 = '#00b894', V3 = '#f47230';

function areaSvg(d: Analitica): string {
  const W = 680, H = 200, pl = 56, pr = 12, pt = 12, pb = 24;
  const vals = d.serieMensual.map(m => Number(m.volumen || 0));
  const max = Math.max(...vals, 1) * 1.1;
  const x = (i: number) => pl + (i / Math.max(vals.length - 1, 1)) * (W - pl - pr);
  const y = (v: number) => pt + (1 - v / max) * (H - pt - pb);
  const line = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(vals.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const grid = [0, 0.5, 1].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="#e2e8f0"/><text x="${pl - 6}" y="${y(max * f) + 4}" font-size="10" fill="#64748b" text-anchor="end">${esc(soles(max * f, 0))}</text>`).join('');
  const labels = d.serieMensual.map((m, i) => `<text x="${x(i)}" y="${H - 6}" font-size="10" fill="#64748b" text-anchor="middle">${monthLabel(m.mes)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${V1}" stop-opacity=".28"/><stop offset="1" stop-color="${V1}" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#g)"/><path d="${line}" fill="none" stroke="${V1}" stroke-width="2"/>${labels}</svg>`;
}

function stackedSvg(d: Analitica): string {
  const W = 680, H = 200, pl = 30, pr = 8, pt = 10, pb = 24;
  const rows = d.serieMensual.map(m => [Math.max(0, m.solicitudes - m.completadas - m.canceladas), m.completadas, m.canceladas]);
  const max = Math.max(...rows.map(r => r[0] + r[1] + r[2]), 1) * 1.1;
  const slot = (W - pl - pr) / Math.max(rows.length, 1);
  const bw = Math.min(30, slot * 0.56);
  const y = (v: number) => pt + (1 - v / max) * (H - pt - pb);
  const colors = [V1, V2, V3];
  let out = '';
  rows.forEach((r, i) => {
    const cx = pl + slot * (i + 0.5);
    let acc = 0;
    r.forEach((v, k) => { if (!v) return; const y0 = y(acc), y1 = y(acc + v); acc += v; out += `<rect x="${cx - bw / 2}" y="${y1}" width="${bw}" height="${Math.max(1, y0 - y1 - (k ? 2 : 0))}" fill="${colors[k]}"/>`; });
    out += `<text x="${cx}" y="${H - 6}" font-size="10" fill="#64748b" text-anchor="middle">${monthLabel(d.serieMensual[i].mes)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%"><line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="#e2e8f0"/>${out}</svg>`;
}

function ranked(rows: { label: string; value: number; display: string; meta?: string }[], color = V1): string {
  const max = Math.max(...rows.map(r => r.value), 0);
  return rows.map(r => `<div class="row"><div class="rh"><span>${esc(r.label)}</span><b>${esc(r.display)}</b></div><div class="tr"><i style="width:${max && r.value ? Math.max(2, (r.value / max) * 100) : 0}%;background:${color}"></i></div>${r.meta ? `<small>${esc(r.meta)}</small>` : ''}</div>`).join('') || '<p class="muted">Sin datos.</p>';
}

export function reportHtml(d: Analitica): string {
  const k = d.kpis;
  const kpis = [
    ['Volumen transaccional', soles(k.volumenTotal), `Ticket promedio ${soles(k.ticketPromedio)}`],
    ['Solicitudes RFQ', n(k.solicitudesTotal), `${n(k.solicitudesEnCurso)} en curso · ${n(k.solicitudesCompletadas)} completadas`],
    ['Tasa de cumplimiento', `${Number(k.tasaCumplimiento || 0).toFixed(1)}%`, `${n(k.solicitudesFallidas)} canceladas o no entregadas`],
    ['Calificación promedio', k.calificacionPromedio != null ? `${Number(k.calificacionPromedio).toFixed(1)} / 5` : 'Sin datos', `${n(k.evaluacionesTotal)} evaluaciones`],
  ];
  const ev = d.evaluaciones;
  const dims = [['Servicio', ev.dimensiones.servicio], ['Calidad', ev.dimensiones.calidad], ['Tiempo de entrega', ev.dimensiones.tiempo], ['Comunicación', ev.dimensiones.comunicacion]] as const;
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
  *{box-sizing:border-box} body{font-family:-apple-system,Roboto,Segoe UI,Arial,sans-serif;color:#172033;margin:0;padding:28px;font-size:12px}
  h1{margin:0 0 4px;font-size:22px} h2{margin:0 0 10px;font-size:14px} .muted{color:#64748b}
  .grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0}
  .card{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;break-inside:avoid}
  .kpi span{color:#64748b} .kpi b{display:block;font-size:18px;margin:6px 0 2px}
  .two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}
  .row{margin-bottom:8px} .rh{display:flex;justify-content:space-between;gap:8px;margin-bottom:3px} .rh span{font-weight:600}
  .tr{height:7px;border-radius:9px;background:#eef2f7;overflow:hidden} .tr i{display:block;height:100%;border-radius:9px}
  .row small{color:#64748b} .legend{display:flex;gap:14px;margin-bottom:6px;color:#64748b} .legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px}
  .hero{font-size:30px;font-weight:800} table{width:100%;border-collapse:collapse;margin-top:6px} td,th{text-align:left;padding:4px 0;border-bottom:1px solid #eef2f7}
  </style></head><body>
  <h1>Dashboard administrativo · Nethink B2B</h1>
  <div class="muted">Últimos ${d.meses} meses · Generado ${esc(new Date(d.generadoEn).toLocaleString('es-PE'))}</div>
  <div class="grid4">${kpis.map(([a, b, c]) => `<div class="card kpi"><span>${a}</span><b>${esc(b)}</b><small class="muted">${esc(c)}</small></div>`).join('')}</div>
  <div class="card" style="margin-bottom:10px"><h2>Volumen transaccional por mes</h2>${areaSvg(d)}</div>
  <div class="two">
    <div class="card"><h2>Solicitudes por mes</h2><div class="legend"><span><i style="background:${V1}"></i>En curso</span><span><i style="background:${V2}"></i>Completadas</span><span><i style="background:${V3}"></i>Canceladas</span></div>${stackedSvg(d)}</div>
    <div class="card"><h2>Evaluaciones</h2><div class="hero">${ev.promedio != null ? Number(ev.promedio).toFixed(1) : '—'} <span class="muted" style="font-size:12px;font-weight:400">${n(ev.total)} evaluaciones</span></div>
      <table>${dims.map(([l, v]) => `<tr><td>${l}</td><td style="text-align:right"><b>${v != null ? Number(v).toFixed(1) : '—'}</b></td></tr>`).join('')}</table></div>
  </div>
  <div class="two">
    <div class="card"><h2>Estado de las solicitudes</h2>${ranked(d.porEstado.slice(0, 8).map(e => ({ label: e.etiqueta, value: e.cantidad, display: n(e.cantidad) })))}</div>
    <div class="card"><h2>Top proveedores</h2>${ranked(d.topProveedores.map(p => ({ label: p.razonSocial, value: Number(p.volumen), display: soles(p.volumen, 0), meta: `${n(p.solicitudes)} solicitudes · ${p.calificacion != null ? '★ ' + p.calificacion.toFixed(1) : 'sin evaluaciones'}` })))}</div>
  </div>
  <div class="card"><h2>Categorías más pedidas</h2>${ranked(d.categorias.map(c => ({ label: c.categoria, value: Number(c.volumen), display: soles(c.volumen, 0), meta: `${n(c.unidades)} unidades` })))}</div>
  </body></html>`;
}

export function reportCsv(d: Analitica): string {
  const rows: (string | number)[][] = [];
  const k = d.kpis;
  rows.push(['Dashboard administrativo - Nethink B2B'], ['Periodo', `Últimos ${d.meses} meses`], ['Generado', new Date(d.generadoEn).toLocaleString('es-PE')], []);
  rows.push(['Indicador', 'Valor']);
  ([['Volumen transaccional (S/)', Number(k.volumenTotal || 0).toFixed(2)], ['Ticket promedio (S/)', Number(k.ticketPromedio || 0).toFixed(2)], ['Solicitudes', k.solicitudesTotal ?? 0], ['En curso', k.solicitudesEnCurso ?? 0], ['Completadas', k.solicitudesCompletadas ?? 0], ['Canceladas/no entregadas', k.solicitudesFallidas ?? 0], ['Tasa de cumplimiento (%)', k.tasaCumplimiento ?? 0], ['Calificación promedio', k.calificacionPromedio ?? ''], ['Evaluaciones', k.evaluacionesTotal ?? 0], ['Usuarios activos', k.usuariosActivos ?? 0], ['Proveedores activos', k.proveedoresActivos ?? 0], ['Reclamos abiertos', k.reclamosAbiertos ?? 0]] as (string | number)[][]).forEach(r => rows.push(r));
  rows.push([], ['Mes', 'Solicitudes', 'Completadas', 'Canceladas', 'Volumen (S/)', 'Nuevos usuarios']);
  d.serieMensual.forEach(m => rows.push([monthLabel(m.mes, true), m.solicitudes, m.completadas, m.canceladas, Number(m.volumen).toFixed(2), m.nuevosUsuarios]));
  rows.push([], ['Estado', 'Solicitudes']);
  d.porEstado.forEach(e => rows.push([e.etiqueta, e.cantidad]));
  rows.push([], ['Proveedor', 'Solicitudes', 'Volumen (S/)', 'Calificación']);
  d.topProveedores.forEach(p => rows.push([p.razonSocial, p.solicitudes, Number(p.volumen).toFixed(2), p.calificacion ?? '']));
  rows.push([], ['Categoría', 'Unidades', 'Volumen (S/)']);
  d.categorias.forEach(c => rows.push([c.categoria, c.unidades, Number(c.volumen).toFixed(2)]));
  const cell = (v: string | number) => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
}

/** Genera el PDF con gráficas y abre la hoja de compartir del sistema. */
export async function exportPdf(d: Analitica): Promise<void> {
  const html = reportHtml(d);
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html, width: 842, height: 595 });
  const target = `${FileSystem.cacheDirectory}dashboard-nethink-${stamp()}.pdf`;
  await FileSystem.moveAsync({ from: uri, to: target }).catch(() => undefined);
  const finalUri = (await FileSystem.getInfoAsync(target)).exists ? target : uri;
  await Sharing.shareAsync(finalUri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Compartir dashboard' });
}

/** Genera el CSV (abre en Excel/Sheets) y lo comparte. */
export async function exportCsv(d: Analitica): Promise<void> {
  const csv = reportCsv(d);
  const name = `dashboard-nethink-${stamp()}.csv`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, csv, { encoding: FileSystem.EncodingType.UTF8 });
  await Sharing.shareAsync(uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: 'Compartir datos del dashboard' });
}
