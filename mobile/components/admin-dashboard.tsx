import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, SkeletonBlock } from '@/components/ui';
import { AreaChart, RankedBars, SegmentBar, StackedBars, Stars, compact, money } from '@/components/charts';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';
import { Analitica, exportCsv, exportPdf, monthLabel } from '@/services/dashboard-export';

const PERIODOS = [3, 6, 12];
const n = (v: unknown) => Number(v || 0).toLocaleString('es-PE');

/**
 * Dashboard del administrador (móvil): una sola llamada a /solicitudes/admin/analitica,
 * gráficas táctiles y exportación a PDF / CSV con la hoja de compartir del sistema.
 */
export function AdminDashboard() {
  const styles = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const [meses, setMeses] = useState(6);
  const [data, setData] = useState<Analitica | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async (m: number, mode: 'initial' | 'refresh' = 'initial') => {
    mode === 'refresh' ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      setData(await b2bService.adminAnalytics(m));
    } catch (e) {
      // El plan gratuito duerme: un reintento automático cubre el primer arranque.
      try { setData(await b2bService.adminAnalytics(m)); }
      catch (e2) { setError(apiError(e2, 'No se pudieron cargar los indicadores.')); }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(meses); }, [load, meses]);

  const doExport = async (kind: 'pdf' | 'csv') => {
    if (!data || exporting) return;
    setExporting(kind);
    setNotice(null);
    try {
      kind === 'pdf' ? await exportPdf(data) : await exportCsv(data);
    } catch (e) {
      setNotice({ ok: false, text: 'No se pudo generar el archivo. Inténtalo otra vez.' });
    } finally {
      setExporting(null);
    }
  };

  const derived = useMemo(() => {
    if (!data) return null;
    const serie = data.serieMensual || [];
    const labels = serie.map(m => monthLabel(m.mes));
    const ult = serie[serie.length - 1], prev = serie[serie.length - 2];
    const delta = (a?: number, b?: number) => (a == null || !b ? null : ((a - b) / b) * 100);
    const byGroup = (g: string) => (data.porEstado || []).filter(e => e.grupo === g).reduce((a, e) => a + e.cantidad, 0);
    const totalEstados = (data.porEstado || []).reduce((a, e) => a + e.cantidad, 0);
    return {
      labels,
      volumen: serie.map(m => Number(m.volumen || 0)),
      stack: [
        { name: 'En curso', color: c.viz1, values: serie.map(m => Math.max(0, m.solicitudes - m.completadas - m.canceladas)) },
        { name: 'Completadas', color: c.viz2, values: serie.map(m => m.completadas) },
        { name: 'Canceladas', color: c.viz3, values: serie.map(m => m.canceladas) },
      ],
      dVol: delta(Number(ult?.volumen), Number(prev?.volumen)),
      dSol: delta(ult?.solicitudes, prev?.solicitudes),
      grupos: [
        { label: 'En curso', value: byGroup('curso') + byGroup('otro'), color: c.viz1 },
        { label: 'Completadas', value: byGroup('completada'), color: c.viz2 },
        { label: 'Canceladas', value: byGroup('fallida'), color: c.viz3 },
      ],
      estados: (data.porEstado || []).slice(0, 5).map(e => ({ label: e.etiqueta, value: e.cantidad, display: n(e.cantidad), meta: totalEstados ? `${Math.round((e.cantidad / totalEstados) * 100)}% del total` : undefined })),
      proveedores: (data.topProveedores || []).map(p => ({ label: p.razonSocial || `Proveedor #${p.idProveedor}`, value: Number(p.volumen || 0), display: money(Number(p.volumen || 0), 0), meta: `${n(p.solicitudes)} solicitudes · ${p.calificacion != null ? '★ ' + p.calificacion.toFixed(1) : 'sin evaluaciones'}` })),
      categorias: (data.categorias || []).map(x => ({ label: x.categoria, value: Number(x.volumen || 0), display: money(Number(x.volumen || 0), 0), meta: `${n(x.unidades)} unidades` })),
      distribucion: (data.evaluaciones?.distribucion || []).map(x => ({ label: `${x.estrellas} ${x.estrellas === 1 ? 'estrella' : 'estrellas'}`, value: x.cantidad, display: `${n(x.cantidad)}${data.evaluaciones.total ? ` · ${Math.round((x.cantidad / data.evaluaciones.total) * 100)}%` : ''}` })),
    };
  }, [data, c]);

  const header = <View style={styles.header}>
    <Text style={styles.subtitle}>Operación de la plataforma en los últimos {meses} meses.</Text>
    <View style={styles.toolbar}>
      <View style={styles.segmented} accessibilityRole="radiogroup">
        {PERIODOS.map(p => <Pressable key={p} onPress={() => setMeses(p)} disabled={loading} accessibilityRole="radio" accessibilityState={{ checked: meses === p }} style={[styles.segment, meses === p && styles.segmentOn]}>
          <Text style={[styles.segmentText, meses === p && styles.segmentTextOn]}>{p} meses</Text>
        </Pressable>)}
      </View>
    </View>
    <View style={styles.exportRow}>
      <Pressable onPress={() => void doExport('pdf')} disabled={!data || !!exporting} style={({ pressed }) => [styles.exportBtn, pressed && styles.pressed, (!data || !!exporting) && styles.disabled]} accessibilityRole="button" accessibilityLabel="Exportar dashboard en PDF">
        {exporting === 'pdf' ? <ActivityIndicator size="small" color={c.accentText} /> : <Ionicons name="document-text-outline" size={18} color={c.accentText} />}
        <Text style={styles.exportText}>PDF</Text>
      </Pressable>
      <Pressable onPress={() => void doExport('csv')} disabled={!data || !!exporting} style={({ pressed }) => [styles.exportBtn, pressed && styles.pressed, (!data || !!exporting) && styles.disabled]} accessibilityRole="button" accessibilityLabel="Exportar datos en Excel CSV">
        {exporting === 'csv' ? <ActivityIndicator size="small" color={c.accentText} /> : <Ionicons name="grid-outline" size={18} color={c.accentText} />}
        <Text style={styles.exportText}>Excel (CSV)</Text>
      </Pressable>
    </View>
    {notice ? <Text style={[styles.notice, !notice.ok && styles.noticeError]}>{notice.text}</Text> : null}
  </View>;

  if (loading && !data) return <ScrollView contentContainerStyle={styles.list}>{header}
    <View style={styles.kpiGrid}>{[0, 1, 2, 3].map(i => <Card key={i} style={styles.kpi}><SkeletonBlock style={{ width: '60%', height: 12 }} /><SkeletonBlock style={{ width: '80%', height: 24 }} /><SkeletonBlock style={{ width: '50%', height: 10 }} /></Card>)}</View>
    <Card><SkeletonBlock style={{ width: '45%', height: 16 }} /><SkeletonBlock style={{ width: '100%', height: 160 }} /></Card>
  </ScrollView>;

  if (error && !data) return <ScrollView contentContainerStyle={styles.list}>{header}
    <Card style={styles.stateCard}>
      <Ionicons name="cloud-offline-outline" size={28} color={c.muted} />
      <Text style={styles.cardTitle}>No pudimos cargar el dashboard</Text>
      <Text style={styles.copy}>{error}</Text>
      <Button title="Reintentar" variant="secondary" onPress={() => void load(meses)} />
    </Card>
  </ScrollView>;

  if (!data || !derived) return null;
  const k = data.kpis;
  const ev = data.evaluaciones;

  return <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(meses, 'refresh')} tintColor={c.accent} />}>
    {header}

    <View style={styles.kpiGrid}>
      <Kpi styles={styles} label="Volumen" value={`S/ ${compact(Number(k.volumenTotal || 0))}`} detail={`Ticket ${money(Number(k.ticketPromedio || 0), 0)}`} delta={derived.dVol} />
      <Kpi styles={styles} label="Solicitudes" value={n(k.solicitudesTotal)} detail={`${n(k.solicitudesEnCurso)} en curso`} delta={derived.dSol} />
      <Kpi styles={styles} label="Cumplimiento" value={`${Number(k.tasaCumplimiento || 0).toFixed(1)}%`} detail={`${n(k.solicitudesFallidas)} canceladas`} />
      <Kpi styles={styles} label="Calificación" value={k.calificacionPromedio != null ? `${Number(k.calificacionPromedio).toFixed(1)}/5` : '—'} detail={`${n(k.evaluacionesTotal)} evaluaciones`} />
    </View>

    <View style={styles.strip}>
      <StripItem styles={styles} label="Usuarios activos" value={`${n(k.usuariosActivos)}/${n(k.usuariosTotal)}`} />
      <StripItem styles={styles} label="Proveedores" value={`${n(k.proveedoresActivos)}/${n(k.proveedoresTotal)}`} />
      <StripItem styles={styles} label="Reclamos abiertos" value={n(k.reclamosAbiertos)} />
    </View>

    <Card>
      <Text style={styles.cardTitle}>Volumen transaccional</Text>
      <Text style={styles.copy}>Toca el gráfico para ver cada mes.</Text>
      {derived.volumen.some(v => v > 0) ? <AreaChart labels={derived.labels} values={derived.volumen} format={v => money(v)} /> : <Empty styles={styles} text="Aún no hay montos registrados en este periodo." />}
    </Card>

    <Card>
      <Text style={styles.cardTitle}>Solicitudes por mes</Text>
      <StackedBars labels={derived.labels} series={derived.stack} />
    </Card>

    <Card>
      <Text style={styles.cardTitle}>Estado de las solicitudes</Text>
      <SegmentBar parts={derived.grupos} />
      {derived.estados.length ? <RankedBars rows={derived.estados} /> : <Empty styles={styles} text="Todavía no hay solicitudes." />}
    </Card>

    <Card>
      <Text style={styles.cardTitle}>Evaluaciones de proveedores</Text>
      {ev.total ? <>
        <View style={styles.scoreRow}>
          <Text style={styles.scoreValue}>{ev.promedio != null ? Number(ev.promedio).toFixed(1) : '—'}</Text>
          <View style={{ gap: 4, flex: 1 }}>
            <Stars value={ev.promedio} size={16} />
            <Text style={styles.copy}>{n(ev.total)} evaluaciones · {Math.round(ev.tasaEvaluacion || 0)}% de pedidos entregados</Text>
          </View>
        </View>
        {([['Servicio', ev.dimensiones.servicio], ['Calidad', ev.dimensiones.calidad], ['Tiempo de entrega', ev.dimensiones.tiempo], ['Comunicación', ev.dimensiones.comunicacion]] as const).map(([l, v]) =>
          <View key={l} style={styles.dimRow}><Text style={styles.dimLabel}>{l}</Text><View style={styles.dimTrack}><View style={[styles.dimBar, { width: `${((v || 0) / 5) * 100}%`, backgroundColor: c.viz2 }]} /></View><Text style={styles.dimValue}>{v != null ? Number(v).toFixed(1) : '—'}</Text></View>)}
        <Text style={styles.subhead}>Distribución</Text>
        <RankedBars rows={derived.distribucion} color={c.viz2} />
        {ev.recientes?.length ? <><Text style={styles.subhead}>Últimos comentarios</Text>
          {ev.recientes.slice(0, 3).map(r => <View key={r.idSolicitud} style={styles.review}>
            <View style={styles.reviewTop}><Text style={styles.reviewName} numberOfLines={1}>{r.proveedor}</Text><Text style={styles.reviewScore}>★ {Number(r.promedio).toFixed(1)}</Text></View>
            {r.comentario ? <Text style={styles.reviewText}>“{r.comentario}”</Text> : null}
          </View>)}
        </> : null}
      </> : <Empty styles={styles} text="Aún no hay evaluaciones. Aparecerán cuando los clientes califiquen sus pedidos entregados." />}
    </Card>

    <Card>
      <Text style={styles.cardTitle}>Top proveedores</Text>
      {derived.proveedores.length ? <RankedBars rows={derived.proveedores} /> : <Empty styles={styles} text="Sin ventas registradas." />}
    </Card>

    <Card>
      <Text style={styles.cardTitle}>Categorías más pedidas</Text>
      {derived.categorias.length ? <RankedBars rows={derived.categorias} /> : <Empty styles={styles} text="Sin pedidos por categoría." />}
    </Card>

    <Text style={styles.footnote}>Actualizado {new Date(data.generadoEn).toLocaleString('es-PE')}. Desliza hacia abajo para actualizar.</Text>
  </ScrollView>;
}

function Kpi({ styles, label, value, detail, delta }: { styles: any; label: string; value: string; detail: string; delta?: number | null }) {
  return <Card style={styles.kpi}>
    <Text style={styles.kpiLabel}>{label}</Text>
    <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={styles.kpiDetail} numberOfLines={1}>{detail}</Text>
    {delta != null ? <Text style={[styles.delta, delta < 0 && styles.deltaDown]}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(0)}% vs. mes anterior</Text> : null}
  </Card>;
}

function StripItem({ styles, label, value }: { styles: any; label: string; value: string }) {
  return <View style={styles.stripItem}><Text style={styles.stripLabel} numberOfLines={1}>{label}</Text><Text style={styles.stripValue}>{value}</Text></View>;
}

function Empty({ styles, text }: { styles: any; text: string }) {
  return <View style={styles.empty}><Text style={styles.emptyText}>{text}</Text></View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  list: { padding: spacing.md, gap: 12, paddingBottom: spacing.xl },
  header: { gap: 10 },
  subtitle: { color: c.muted, lineHeight: 20 },
  toolbar: { flexDirection: 'row' },
  segmented: { flexDirection: 'row', padding: 3, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, flex: 1 },
  segment: { flex: 1, minHeight: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: c.surfaceRaised },
  segmentText: { color: c.muted, fontWeight: '700', fontSize: 13 },
  segmentTextOn: { color: c.text },
  exportRow: { flexDirection: 'row', gap: 8 },
  exportBtn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSoft },
  exportText: { color: c.accentText, fontWeight: '800' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
  notice: { padding: 10, borderRadius: 10, backgroundColor: 'rgba(34,197,94,0.1)', color: c.successText, overflow: 'hidden' },
  noticeError: { backgroundColor: 'rgba(239,68,68,0.1)', color: c.dangerText },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: { width: '48%', flexGrow: 1, gap: 4, padding: 14 },
  kpiLabel: { color: c.muted, fontSize: 12 },
  kpiValue: { color: c.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  kpiDetail: { color: c.muted, fontSize: 12 },
  delta: { color: c.successText, fontSize: 11, fontWeight: '700' },
  deltaDown: { color: c.dangerText },
  strip: { flexDirection: 'row', borderWidth: 1, borderColor: c.border, borderRadius: 14, backgroundColor: c.surface, overflow: 'hidden' },
  stripItem: { flex: 1, paddingVertical: 10, paddingHorizontal: 10, borderRightWidth: 1, borderRightColor: c.border },
  stripLabel: { color: c.muted, fontSize: 11 },
  stripValue: { color: c.text, fontWeight: '800', marginTop: 2, fontVariant: ['tabular-nums'] },
  cardTitle: { fontSize: 16, fontWeight: '800', color: c.text },
  copy: { color: c.muted, lineHeight: 19, fontSize: 13 },
  subhead: { color: c.text, fontWeight: '800', marginTop: 6 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  scoreValue: { color: c.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  dimRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dimLabel: { width: 118, color: c.muted, fontSize: 13 },
  dimTrack: { flex: 1, height: 8, borderRadius: 99, backgroundColor: c.surfaceSoft, overflow: 'hidden' },
  dimBar: { height: '100%', borderRadius: 99 },
  dimValue: { width: 30, textAlign: 'right', color: c.text, fontWeight: '800' },
  review: { gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  reviewName: { flex: 1, color: c.text, fontWeight: '700' },
  reviewScore: { color: c.star, fontWeight: '800' },
  reviewText: { color: c.textSoft, lineHeight: 19 },
  empty: { padding: 16, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: c.border },
  emptyText: { color: c.muted, textAlign: 'center', lineHeight: 19 },
  stateCard: { alignItems: 'flex-start', gap: 8 },
  footnote: { color: c.muted, fontSize: 12, textAlign: 'center', marginTop: 4 },
}));
