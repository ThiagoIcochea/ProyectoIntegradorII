import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { useTheme } from '@/hooks/use-theme';
import { paletteFor } from '@/constants/theme';

/** Ticks "bonitos" desde 0 hasta >= max. */
export function niceTicks(max: number, count = 4): number[] {
  if (!max || max <= 0) return [0, 1];
  const raw = max / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw) || raw;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(+v.toFixed(6));
  if (ticks[ticks.length - 1] < max) ticks.push(+(ticks[ticks.length - 1] + step).toFixed(6));
  return ticks;
}

export const compact = (v: number) => {
  const n = Math.abs(v);
  if (n >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace('.0', '')} M`;
  if (n >= 1000) return `${(v / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.0', '')} k`;
  return String(Math.round(v));
};

export const money = (v: number, decimals = 2) =>
  `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;

function useWidth() {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => { const w = Math.floor(e.nativeEvent.layout.width); if (w !== width) setWidth(w); };
  return { width, onLayout };
}

/**
 * Serie única en el tiempo (área + línea). Toca el gráfico para leer un mes:
 * el valor aparece en la fila de lectura superior (no hay hover en móvil).
 */
export function AreaChart({ labels, values, format, height = 200 }: { labels: string[]; values: number[]; format: (v: number) => string; height?: number }) {
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const styles = useStyles();
  const { width, onLayout } = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const pad = { t: 12, r: 10, b: 22, l: 46 };
  const ticks = useMemo(() => niceTicks(Math.max(...values, 0), 3), [values]);
  const max = ticks[ticks.length - 1] || 1;
  const n = Math.max(values.length - 1, 1);
  const x = (i: number) => pad.l + (i / n) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = values.length ? `${line} L${x(values.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : '';
  const active = sel ?? values.length - 1;
  const step = Math.ceil(labels.length / Math.max(1, Math.floor((width - pad.l - pad.r) / 44)));

  const pick = (px: number) => {
    if (!values.length || !width) return;
    const i = Math.round(((px - pad.l) / (width - pad.l - pad.r)) * n);
    setSel(Math.max(0, Math.min(values.length - 1, i)));
  };

  return <View>
    <View style={styles.readout}>
      <Text style={styles.readoutLabel}>{labels[active] || ''}{sel == null ? ' · último mes' : ''}</Text>
      <Text style={styles.readoutValue}>{format(values[active] || 0)}</Text>
    </View>
    <View onLayout={onLayout} style={{ height }} onStartShouldSetResponder={() => true} onResponderGrant={e => pick(e.nativeEvent.locationX)} onResponderMove={e => pick(e.nativeEvent.locationX)}
      accessible accessibilityLabel={labels.map((l, i) => `${l}: ${format(values[i] || 0)}`).join(', ')}>
      {width > 0 ? <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.viz1} stopOpacity={0.3} />
            <Stop offset="1" stopColor={c.viz1} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {ticks.map(t => <Line key={`g${t}`} x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke={c.border} strokeOpacity={0.6} strokeWidth={1} />)}
        {ticks.map(t => <SvgText key={`t${t}`} x={pad.l - 6} y={y(t) + 4} fontSize={10} fill={c.muted} textAnchor="end">{compact(t)}</SvgText>)}
        <Path d={area} fill="url(#areaFill)" />
        <Path d={line} fill="none" stroke={c.viz1} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {sel != null ? <Line x1={x(sel)} x2={x(sel)} y1={pad.t} y2={height - pad.b} stroke={c.muted} strokeDasharray="3 3" /> : null}
        {values.length ? <Circle cx={x(active)} cy={y(values[active] || 0)} r={5} fill={c.viz1} stroke={c.surfaceRaised} strokeWidth={2} /> : null}
        {labels.map((l, i) => (i % step === 0 || i === labels.length - 1) ? <SvgText key={`x${i}`} x={x(i)} y={height - 6} fontSize={10} fill={c.muted} textAnchor="middle">{l}</SvgText> : null)}
      </Svg> : null}
    </View>
  </View>;
}

export interface StackSeries { name: string; color: string; values: number[] }

/** Barras apiladas por mes; toca una columna para ver el desglose. */
export function StackedBars({ labels, series, height = 200 }: { labels: string[]; series: StackSeries[]; height?: number }) {
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const styles = useStyles();
  const { width, onLayout } = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const pad = { t: 10, r: 6, b: 22, l: 30 };
  const totals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] || 0), 0));
  const ticks = niceTicks(Math.max(...totals, 0), 3);
  const max = ticks[ticks.length - 1] || 1;
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const slot = labels.length ? (width - pad.l - pad.r) / labels.length : 0;
  const barW = Math.max(6, Math.min(28, slot * 0.58));
  const active = sel ?? labels.length - 1;
  const step = Math.ceil(labels.length / Math.max(1, Math.floor((width - pad.l - pad.r) / 38)));

  return <View>
    <View style={styles.legend}>
      {series.map(s => <View key={s.name} style={styles.legendItem}><View style={[styles.swatch, { backgroundColor: s.color }]} /><Text style={styles.legendText}>{s.name} <Text style={styles.legendValue}>{s.values.reduce((a, b) => a + (b || 0), 0)}</Text></Text></View>)}
    </View>
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 ? <Svg width={width} height={height}>
        {ticks.map(t => <Line key={`g${t}`} x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke={c.border} strokeOpacity={0.6} />)}
        {ticks.map(t => <SvgText key={`t${t}`} x={pad.l - 6} y={y(t) + 4} fontSize={10} fill={c.muted} textAnchor="end">{t}</SvgText>)}
        {labels.map((l, i) => {
          const cx = pad.l + slot * (i + 0.5);
          let acc = 0;
          const present = series.filter(s => (s.values[i] || 0) > 0);
          const dim = sel != null && sel !== i;
          return [
            ...present.map((s, k) => {
              const v = s.values[i] || 0;
              const y0 = y(acc), y1 = y(acc + v);
              acc += v;
              const h = Math.max(1, y0 - y1 - (k > 0 ? 2 : 0));
              const top = k === present.length - 1;
              return <Rect key={`${i}-${s.name}`} x={cx - barW / 2} y={y1} width={barW} height={h} rx={top ? 3 : 0} fill={s.color} opacity={dim ? 0.35 : 1} />;
            }),
            (i % step === 0 || i === labels.length - 1) ? <SvgText key={`x${i}`} x={cx} y={height - 6} fontSize={10} fill={c.muted} textAnchor="middle">{l}</SvgText> : null,
          ];
        })}
      </Svg> : null}
      {width > 0 ? <View style={StyleSheet.absoluteFill}>
        <View style={{ flexDirection: 'row', marginLeft: pad.l, marginRight: pad.r, flex: 1 }}>
          {labels.map((l, i) => <Pressable key={l + i} style={{ flex: 1 }} onPress={() => setSel(sel === i ? null : i)} accessibilityRole="button"
            accessibilityLabel={`${l}: ${series.map(s => `${s.name} ${s.values[i] || 0}`).join(', ')}`} />)}
        </View>
      </View> : null}
    </View>
    {labels.length ? <View style={styles.breakdown}>
      <Text style={styles.readoutLabel}>{labels[active]}{sel == null ? ' · último mes' : ''}</Text>
      <View style={styles.breakdownRow}>
        {series.map(s => <Text key={s.name} style={styles.breakdownItem}><Text style={{ color: s.color }}>● </Text>{s.name} <Text style={styles.legendValue}>{s.values[active] || 0}</Text></Text>)}
      </View>
    </View> : null}
  </View>;
}

export interface RankedRow { label: string; value: number; display: string; meta?: string }

/** Barras horizontales ordenadas con el valor rotulado (un solo color). */
export function RankedBars({ rows, color }: { rows: RankedRow[]; color?: string }) {
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const styles = useStyles();
  const max = Math.max(...rows.map(r => r.value || 0), 0);
  return <View style={{ gap: 12 }}>
    {rows.map((r, i) => <View key={r.label + i} accessible accessibilityLabel={`${r.label}: ${r.display}${r.meta ? ', ' + r.meta : ''}`}>
      <View style={styles.rankHead}><Text style={styles.rankLabel} numberOfLines={1}>{r.label}</Text><Text style={styles.rankValue}>{r.display}</Text></View>
      <View style={styles.track}><View style={[styles.bar, { width: `${max && r.value ? Math.max(2, (r.value / max) * 100) : 0}%`, backgroundColor: color || c.viz1 }]} /></View>
      {r.meta ? <Text style={styles.rankMeta}>{r.meta}</Text> : null}
    </View>)}
  </View>;
}

/** Barra segmentada de partes de un total con leyenda numérica. */
export function SegmentBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const styles = useStyles();
  const total = parts.reduce((a, p) => a + p.value, 0);
  return <View style={{ gap: 10 }}>
    <View style={styles.seg}>{parts.filter(p => p.value > 0).map(p => <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} />)}</View>
    <View style={styles.legend}>
      {parts.map(p => <View key={p.label} style={styles.legendItem}><View style={[styles.swatch, { backgroundColor: p.color }]} /><Text style={styles.legendText}>{p.label} <Text style={styles.legendValue}>{p.value}</Text> {total ? `${Math.round((p.value / total) * 100)}%` : ''}</Text></View>)}
    </View>
  </View>;
}

export function Stars({ value, size = 14 }: { value: number | null; size?: number }) {
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const n = Math.round(value || 0);
  return <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={`${value ?? 0} de 5`}>
    {[1, 2, 3, 4, 5].map(i => <Svg key={i} width={size} height={size} viewBox="0 0 20 20"><Path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" fill={i <= n ? c.star : c.border} /></Svg>)}
  </View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  readout: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  readoutLabel: { color: c.muted, fontSize: 12 },
  readoutValue: { color: c.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { color: c.muted, fontSize: 12 },
  legendValue: { color: c.text, fontWeight: '800' },
  breakdown: { marginTop: 8, gap: 4 },
  breakdownRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  breakdownItem: { color: c.muted, fontSize: 12 },
  rankHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginBottom: 5 },
  rankLabel: { flex: 1, color: c.text, fontWeight: '600', fontSize: 13 },
  rankValue: { color: c.text, fontWeight: '800', fontSize: 13, fontVariant: ['tabular-nums'] },
  rankMeta: { color: c.muted, fontSize: 11, marginTop: 4 },
  track: { height: 8, borderRadius: 99, backgroundColor: c.surfaceSoft, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 99 },
  seg: { flexDirection: 'row', gap: 2, height: 12, borderRadius: 99, overflow: 'hidden', backgroundColor: c.surfaceSoft },
}));
