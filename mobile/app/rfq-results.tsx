import { useEffect, useMemo, useState } from 'react';
import { FlatList, LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Button, Loading } from '@/components/ui';
import { FadeIn, FlowSteps, ScreenHeader, goBack } from '@/components/screen';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { storage } from '@/services/storage';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);

type Sort = 'score' | 'precio' | 'tiempo';
const SORTS: { key: Sort; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'score', label: 'Recomendado', icon: 'sparkles-outline' },
  { key: 'precio', label: 'Menor precio', icon: 'pricetag-outline' },
  { key: 'tiempo', label: 'Más rápido', icon: 'time-outline' },
];
const PRIORIDAD: Record<string, string> = { BALANCEADO: 'Mejor equilibrio', PRECIO: 'Mejor precio', TIEMPO: 'Entrega rápida' };
const soles = (v: number) => `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const total = (p: any) => Number(p.totalCotizacion ?? p.total ?? 0);
const days = (p: any) => Number(p.tiempoEntregaPromedio ?? p.tiempoEntregaDias ?? 0);
const score = (p: any) => { const n = Number(p.scoreFinal ?? p.score ?? 0); return n <= 1 ? n * 100 : n; };

export default function RfqResults() {
  const styles = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const [data, setData] = useState<any>(null);
  const [sort, setSort] = useState<Sort>('score');
  const [open, setOpen] = useState<number | null>(null);
  const [choosing, setChoosing] = useState<number | null>(null);
  useEffect(() => { storage.getSelectedProvider<any>().then(d => setData(d || { providers: [] })); }, []);

  const providers: any[] = useMemo(() => Array.isArray(data?.providers) ? data.providers : [], [data]);
  const sorted = useMemo(() => {
    const list = [...providers];
    if (sort === 'precio') list.sort((a, b) => total(a) - total(b));
    else if (sort === 'tiempo') list.sort((a, b) => days(a) - days(b) || total(a) - total(b));
    else list.sort((a, b) => score(b) - score(a));
    return list;
  }, [providers, sort]);
  const best = useMemo(() => [...providers].sort((a, b) => score(b) - score(a))[0], [providers]);
  const maxTotal = Math.max(...providers.map(total), 0);
  const minTotal = providers.length ? Math.min(...providers.map(total)) : 0;
  const minDays = providers.length ? Math.min(...providers.map(days)) : 0;
  const cart: any[] = Array.isArray(data?.cart) ? data.cart : [];
  const units = cart.reduce((n, x) => n + Number(x.qty || 0), 0);

  if (!data) return <Loading />;

  const choose = async (item: any) => {
    const id = Number(item.idProveedor || item.id);
    setChoosing(id);
    await storage.setSelectedProvider({ ...data, selected: item });
    setChoosing(null);
    router.push('/quotation');
  };

  return <View style={styles.root}>
    <ScreenHeader title="Proveedores compatibles" subtitle={`${providers.length} ${providers.length === 1 ? 'opción' : 'opciones'} para tu RFQ`} fallback="/(tabs)/catalog" />
    <FlowSteps step={1} />
    <FlatList
      data={sorted}
      keyExtractor={(item, index) => String(item.idProveedor || item.id || index)}
      contentContainerStyle={styles.list}
      ListHeaderComponent={<View style={{ gap: 12 }}>
        <View style={styles.summary}>
          <Ionicons name="cart-outline" size={18} color={c.accentText} />
          <Text style={styles.summaryText} numberOfLines={2}>{cart.length} {cart.length === 1 ? 'producto' : 'productos'} · {units} {units === 1 ? 'unidad' : 'unidades'} · {PRIORIDAD[data?.priority] || 'Mejor equilibrio'}</Text>
          <Pressable onPress={() => goBack('/(tabs)/catalog')} hitSlop={8} accessibilityRole="button"><Text style={styles.link}>Editar</Text></Pressable>
        </View>
        {providers.length > 1 ? <View style={styles.sorts} accessibilityRole="radiogroup">
          {SORTS.map(s => <Pressable key={s.key} onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setSort(s.key); }} accessibilityRole="radio" accessibilityState={{ checked: sort === s.key }} style={[styles.sort, sort === s.key && styles.sortOn]}>
            <Ionicons name={s.icon} size={14} color={sort === s.key ? c.accentText : c.muted} />
            <Text style={[styles.sortText, sort === s.key && styles.sortTextOn]}>{s.label}</Text>
          </Pressable>)}
        </View> : null}
      </View>}
      ListEmptyComponent={<View style={styles.empty}>
        <View style={styles.emptyIcon}><Ionicons name="search-outline" size={28} color={c.muted} /></View>
        <Text style={styles.emptyTitle}>Ningún proveedor cubre este RFQ</Text>
        <Text style={styles.emptyText}>Puede que ningún proveedor tenga stock suficiente para las cantidades pedidas. Reduce cantidades, quita productos o cambia los filtros de precio.</Text>
        <Button title="Ajustar mi RFQ" onPress={() => goBack('/(tabs)/catalog')} />
      </View>}
      renderItem={({ item, index }) => {
        const id = Number(item.idProveedor || item.id);
        const isBest = best && id === Number(best.idProveedor || best.id) && providers.length > 1;
        const expanded = open === id;
        const items: any[] = Array.isArray(item.items) ? item.items : [];
        const saving = maxTotal - total(item);
        return <FadeIn index={index}>
          <View style={[styles.card, isBest && { borderColor: c.primary, borderWidth: 2 }]}>
            <View style={styles.cardTop}>
              <View style={[styles.rank, isBest && { backgroundColor: c.primary }]}><Text style={[styles.rankText, isBest && { color: '#fff' }]}>{index + 1}</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{item.razonSocial || item.nombreProveedor || 'Proveedor'}</Text>
                <View style={styles.badges}>
                  {isBest ? <Text style={[styles.badge, { color: c.accentText }]}>★ Mejor opción</Text> : null}
                  {total(item) === minTotal && providers.length > 1 ? <Text style={[styles.badge, { color: c.successText }]}>Menor precio</Text> : null}
                  {days(item) === minDays && providers.length > 1 ? <Text style={[styles.badge, { color: c.viz1 }]}>Más rápido</Text> : null}
                </View>
              </View>
            </View>

            <View style={styles.metrics}>
              <View style={styles.metric}><Text style={styles.metricLabel}>Total con IGV</Text><Text style={styles.metricValue}>{soles(total(item))}</Text></View>
              <View style={styles.metric}><Text style={styles.metricLabel}>Entrega</Text><Text style={styles.metricValue}>{days(item) || '—'} {days(item) === 1 ? 'día' : 'días'}</Text></View>
            </View>

            <View>
              <View style={styles.scoreHead}><Text style={styles.metricLabel}>Puntaje de recomendación</Text><Text style={styles.scoreValue}>{score(item).toFixed(0)}/100</Text></View>
              <View style={styles.track}><View style={[styles.bar, { width: `${Math.max(3, Math.min(100, score(item)))}%`, backgroundColor: isBest ? c.primary : c.viz2 }]} /></View>
              {saving > 0.5 ? <Text style={styles.saving}>Ahorras {soles(saving)} frente a la oferta más alta</Text> : null}
            </View>

            <Pressable onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOpen(expanded ? null : id); }} style={styles.toggle} accessibilityRole="button" accessibilityState={{ expanded }}>
              <Text style={styles.link}>{expanded ? 'Ocultar detalle' : `Ver detalle (${items.length})`}</Text>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={c.accentText} />
            </Pressable>
            {expanded ? <View style={styles.items}>
              {items.map((it: any, i: number) => <View key={i} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={2}>{it.cantidad}× {it.nombreProducto || it.producto}</Text>
                  <Text style={styles.itemMeta}>{soles(it.precioUnitario)} c/u{it.tipoDescuento === 'VOLUMEN' ? ' · desc. por volumen' : it.tipoDescuento === 'PRODUCTO' ? ` · ${Number(it.valorDescuento || 0)}% dscto.` : ''}</Text>
                </View>
                <Text style={styles.itemTotal}>{soles(it.subtotal)}</Text>
              </View>)}
            </View> : null}

            <Button title="Elegir y cotizar" onPress={() => void choose(item)} loading={choosing === id} variant={isBest ? 'primary' : 'secondary'} />
          </View>
        </FadeIn>;
      }}
    />
  </View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl + 24, gap: 12 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: c.surfaceSoft, borderWidth: 1, borderColor: c.border },
  summaryText: { flex: 1, color: c.text, fontWeight: '600', fontSize: 13 },
  link: { color: c.accentText, fontWeight: '800' },
  sorts: { flexDirection: 'row', gap: 8 },
  sort: { flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  sortOn: { borderColor: c.primary, backgroundColor: c.surfaceSoft },
  sortText: { color: c.muted, fontWeight: '700', fontSize: 12 },
  sortTextOn: { color: c.accentText },
  card: { backgroundColor: c.surfaceRaised, borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rank: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceSoft },
  rankText: { color: c.accentText, fontWeight: '800' },
  name: { color: c.text, fontSize: 17, fontWeight: '800' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  badge: { fontSize: 12, fontWeight: '700' },
  metrics: { flexDirection: 'row', gap: 10 },
  metric: { flex: 1, padding: 12, borderRadius: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  metricLabel: { color: c.muted, fontSize: 12 },
  metricValue: { color: c.text, fontSize: 18, fontWeight: '800', marginTop: 2, fontVariant: ['tabular-nums'] },
  scoreHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  scoreValue: { color: c.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 99, backgroundColor: c.surfaceSoft, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 99 },
  saving: { color: c.successText, fontSize: 12, fontWeight: '700', marginTop: 6 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  items: { gap: 10, padding: 12, borderRadius: 12, backgroundColor: c.surface },
  itemRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  itemName: { color: c.text, fontWeight: '600' },
  itemMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  itemTotal: { color: c.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', gap: 10, paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceSoft },
  emptyTitle: { color: c.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: c.muted, textAlign: 'center', lineHeight: 20, marginBottom: 6 },
}));
