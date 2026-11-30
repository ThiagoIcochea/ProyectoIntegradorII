import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { BackButton, Button, Card, ScreenSkeleton } from '@/components/ui';
import { RankedBars, Stars } from '@/components/charts';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';

/** Evaluaciones recibidas por el proveedor (GET /evaluaciones/proveedor). */
type Item = { idEvaluacion: number; codigo: string; promedio: number; estrellasServicio: number; estrellasCalidad: number; estrellasTiempo: number; estrellasComunicacion: number; comentario: string | null; fecha: string };
type Data = { total: number; promedio: number | null; dimensiones: Record<string, number | null>; distribucion: { estrellas: number; cantidad: number }[]; evaluaciones: Item[] };

export default function ProviderEvaluations() {
  const styles = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await b2bService.providerEvaluations()); }
    catch (e) { setError(apiError(e, 'No se pudieron cargar tus evaluaciones.')); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (loading) return <ScreenSkeleton />;
  const dims = data ? [['Atención y servicio', data.dimensiones.servicio], ['Calidad del producto', data.dimensiones.calidad], ['Tiempo de entrega', data.dimensiones.tiempo], ['Comunicación', data.dimensiones.comunicacion]] as const : [];
  const list = (data?.evaluaciones || []).filter(e => !filter || Math.round(e.promedio) === filter);

  return <SafeAreaView style={styles.root}><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
    <BackButton />
    <Text style={styles.title}>Evaluaciones de clientes</Text>
    <Text style={styles.copy}>Cómo califican tus clientes cada pedido entregado. Esta nota influye en tu posición en las recomendaciones.</Text>

    {error ? <Card><Text style={styles.cardTitle}>No pudimos cargar tus evaluaciones</Text><Text style={styles.copy}>{error}</Text><Button title="Reintentar" variant="secondary" onPress={() => void load()} /></Card> : null}

    {data && !data.total ? <Card><Text style={styles.cardTitle}>Todavía no tienes evaluaciones</Text><Text style={styles.copy}>Cuando un cliente reciba su pedido podrá calificarte en servicio, calidad, tiempo de entrega y comunicación. Te avisaremos por correo.</Text></Card> : null}

    {data && data.total ? <>
      <Card style={styles.hero}>
        <Text style={styles.heroValue}>{data.promedio != null ? data.promedio.toFixed(1) : '—'}</Text>
        <View style={{ gap: 4, flex: 1 }}><Stars value={data.promedio} size={18} /><Text style={styles.copy}>{data.total} {data.total === 1 ? 'evaluación' : 'evaluaciones'}</Text></View>
      </Card>
      <Card>
        <Text style={styles.cardTitle}>Por categoría</Text>
        {dims.map(([l, v]) => <View key={l} style={styles.dimRow}><Text style={styles.dimLabel}>{l}</Text><View style={styles.track}><View style={[styles.bar, { width: `${((v || 0) / 5) * 100}%`, backgroundColor: c.viz2 }]} /></View><Text style={styles.dimValue}>{v != null ? v.toFixed(1) : '—'}</Text></View>)}
      </Card>
      <Card>
        <Text style={styles.cardTitle}>Distribución</Text>
        <RankedBars color={c.viz2} rows={data.distribucion.map(x => ({ label: `${x.estrellas} ${x.estrellas === 1 ? 'estrella' : 'estrellas'}`, value: x.cantidad, display: `${x.cantidad} · ${Math.round((x.cantidad / data.total) * 100)}%` }))} />
      </Card>
      <Card>
        <Text style={styles.cardTitle}>Comentarios</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {[0, 5, 4, 3, 2, 1].map(f => <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="radio" accessibilityState={{ checked: filter === f }} style={[styles.chip, filter === f && styles.chipOn]}><Text style={[styles.chipText, filter === f && styles.chipTextOn]}>{f ? `${f} ★` : 'Todas'}</Text></Pressable>)}
        </ScrollView>
        {list.length ? list.map(e => <View key={e.idEvaluacion} style={styles.item}>
          <View style={styles.itemTop}><Text style={styles.itemCode}>{e.codigo}</Text><Text style={styles.itemScore}>★ {e.promedio.toFixed(1)}</Text></View>
          <Text style={e.comentario ? styles.itemText : styles.copy}>{e.comentario ? `“${e.comentario}”` : 'Sin comentario.'}</Text>
          <Text style={styles.itemMeta}>Servicio {e.estrellasServicio} · Calidad {e.estrellasCalidad} · Tiempo {e.estrellasTiempo} · Comunicación {e.estrellasComunicacion}</Text>
        </View>) : <Text style={styles.copy}>No hay evaluaciones con ese puntaje.</Text>}
      </Card>
    </> : null}
  </ScrollView></SafeAreaView>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  content: { padding: spacing.md, gap: 12, paddingBottom: spacing.xl },
  title: { fontSize: 25, fontWeight: '800', color: c.text },
  copy: { color: c.muted, lineHeight: 20 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: c.text },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroValue: { fontSize: 44, fontWeight: '800', color: c.text, fontVariant: ['tabular-nums'] },
  dimRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dimLabel: { width: 130, color: c.muted, fontSize: 13 },
  track: { flex: 1, height: 8, borderRadius: 99, backgroundColor: c.surfaceSoft, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 99 },
  dimValue: { width: 30, textAlign: 'right', color: c.text, fontWeight: '800' },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: c.border },
  chipOn: { borderColor: c.primary, backgroundColor: c.surfaceSoft },
  chipText: { color: c.muted, fontWeight: '700' },
  chipTextOn: { color: c.accentText },
  item: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.border },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between' },
  itemCode: { color: c.text, fontWeight: '800' },
  itemScore: { color: c.star, fontWeight: '800' },
  itemText: { color: c.text, lineHeight: 20 },
  itemMeta: { color: c.muted, fontSize: 12 },
}));
