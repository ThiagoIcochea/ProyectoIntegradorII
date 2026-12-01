import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, EmptyState, ErrorState, Loading } from '@/components/ui';
import { RequestDetailModal } from '@/components/request-detail-modal';
import { ScreenHeader } from '@/components/screen';
import { EntityCard, FilterChips, SearchBar, StatusChip, dateShort, matches, money } from '@/components/entity';
import { spacing } from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';
import { enrichDetallesConCatalogo, estadoLabel, normalizeEstado } from '@/utils/solicitud';

type Filter = 'todos' | 'entregados' | 'cancelados';
const rid = (x: any) => Number(x?.idSolicitud || x?.id || 0);
const rfq = (x: any) => `RFQ-${new Date(x?.fechaCreacion || Date.now()).getFullYear()}-${String(rid(x)).padStart(4, '0')}`;
const delivered = (x: any) => ['ENTREGADA', 'COMPLETADA'].includes(normalizeEstado(x?.estado));

/** Igual que el historial web: cada pedido tiene Tracking, Evaluar (o ★) y Reclamo. */
export default function History() {
  const styles = useStyles();
  const [items, setItems] = useState<any[] | null>(null), [selected, setSelected] = useState<any>(null), [error, setError] = useState<string | null>(null);
  const [rated, setRated] = useState<Record<string, number>>({}), [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState(''), [filter, setFilter] = useState<Filter>('todos');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [h, ev] = await Promise.all([b2bService.history(), b2bService.myEvaluated().catch(() => ({}))]);
      setItems(Array.isArray(h) ? h : []); setRated(ev || {});
    } catch (e) { setError(apiError(e, 'No se pudo cargar el historial.')); setItems(prev => prev || []); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const open = async (item: any) => {
    try {
      const catalogo = await b2bService.catalog({ categorias: null, marcas: null, precioMin: null, precioMax: null, especificaciones: [] }).catch(() => []);
      setSelected({ ...item, detalles: enrichDetallesConCatalogo(item.detalles || [], catalogo) });
    } catch { setSelected(item); }
  };

  const list = items || [];
  const counts = useMemo(() => ({ todos: list.length, entregados: list.filter(delivered).length, cancelados: list.filter(x => !delivered(x)).length }), [list]);
  const data = useMemo(() => list.filter(x => (filter === 'todos' || (filter === 'entregados' ? delivered(x) : !delivered(x)))
    && matches(q, rfq(x), x.nombreProveedor, x.razonSocial, x.proveedor, estadoLabel(x.estado))), [list, filter, q]);

  if (!items) return <Loading />;
  return <View style={styles.root}>
    <ScreenHeader title="Historial de solicitudes" subtitle="Completadas, entregadas y canceladas" fallback="/(tabs)/more" />
    <FlatList data={data} keyExtractor={(item, index) => String(rid(item) || index)} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={<View style={styles.header}>
        <SearchBar value={q} onChangeText={setQ} placeholder="Buscar proveedor o RFQ" />
        <FilterChips value={filter} onChange={setFilter} options={[
          { key: 'todos', label: 'Todos', count: counts.todos },
          { key: 'entregados', label: 'Entregados', count: counts.entregados },
          { key: 'cancelados', label: 'Cancelados', count: counts.cancelados },
        ]} />
        {error ? <ErrorState title="No pudimos cargar el historial" detail={error} onRetry={() => void load()} /> : null}
      </View>}
      ListEmptyComponent={error ? null : <EmptyState title="Sin historial" detail="Las solicitudes finalizadas aparecerán aquí." />}
      renderItem={({ item }) => {
        const id = rid(item), rating = rated[String(id)];
        return <EntityCard onPress={() => void open(item)} initials={item.nombreProveedor || item.razonSocial || item.proveedor}
          title={item.nombreProveedor || item.razonSocial || item.proveedor || rfq(item)}
          subtitle={`${rfq(item)} · ${dateShort(item.fechaActualizacionEstado || item.fechaFinalizacion || item.fechaCreacion)}`}
          status={<StatusChip estado={item.estado} label={estadoLabel(item.estado)} />}
          amount={item.total != null ? money(item.total) : undefined}>
          <View style={styles.actions}>
            <Button style={styles.flex} title="Tracking" variant="secondary" onPress={() => router.push(`/request/${id}` as never)} />
            {rating != null
              ? <Pressable onPress={() => router.push(`/evaluate/${id}` as never)} accessibilityRole="button" style={styles.rated}><Text style={styles.ratedText}>★ {Number(rating).toFixed(1)}</Text></Pressable>
              : delivered(item) ? <Button style={styles.flex} title="Evaluar" onPress={() => router.push(`/evaluate/${id}` as never)} /> : null}
            <Button style={styles.flex} title="Reclamo" variant="secondary" onPress={() => router.push(`/request/${id}?claim=1` as never)} />
          </View>
        </EntityCard>;
      }} />
    <RequestDetailModal item={selected} visible={!!selected} onClose={() => setSelected(null)} isClient />
  </View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  list: { padding: spacing.md, gap: 12, paddingBottom: 120 },
  header: { gap: 12, marginBottom: 4 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  flex: { flex: 1, minWidth: 92 },
  rated: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.border },
  ratedText: { color: c.star, fontWeight: '800' },
}));
