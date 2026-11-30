import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Linking, RefreshControl, StyleSheet, View } from 'react-native';
import { Button, EmptyState, ErrorState, Loading, confirm } from '@/components/ui';
import { RequestDetailModal } from '@/components/request-detail-modal';
import { EntityCard, FilterChips, ResolvedNote, SearchBar, SectionIntro, StatusChip, dateShort, matches, money } from '@/components/entity';
import { spacing } from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';
import { enrichDetallesConCatalogo, normalizeEstado } from '@/utils/solicitud';

type Filter = 'todos' | 'pendientes' | 'aprobados' | 'rechazados';
const estadoPago = (x: any) => {
  const e = normalizeEstado(x?.estado || x?.estadoPago);
  if (['VALIDANDO', 'PENDIENTE', 'PAGO_VALIDANDO', 'POR_VALIDAR'].includes(e)) return 'VALIDANDO';
  if (e.startsWith('APROB')) return 'APROBADO';
  if (e.startsWith('RECHAZ')) return 'RECHAZADO';
  return e;
};
const etiqueta: Record<string, string> = { VALIDANDO: 'Por validar', APROBADO: 'Aprobado', RECHAZADO: 'Rechazado' };
const voucher = (x: any) => x.comprobanteUrl || x.comprobante_url || x.voucherUrl || x.archivoUrl || x.adjuntoUrl;
const code = (x: any) => `PAG-${new Date(x?.fechaPago || Date.now()).getFullYear()}-${String(x?.idPago || x?.id || 0).padStart(4, '0')}`;

export default function ProviderPayments() {
  const styles = useStyles();
  const [items, setItems] = useState<any[]>([]), [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null), [selected, setSelected] = useState<any>(null);
  const [busy, setBusy] = useState<number | null>(null), [q, setQ] = useState(''), [filter, setFilter] = useState<Filter>('pendientes');

  const load = useCallback(async () => {
    setError(null);
    try { const result: any = await b2bService.providerPayments(); setItems(Array.isArray(result) ? result : result?.data || []); }
    catch (e) { setError(apiError(e)); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const change = async (item: any, action: 'approve' | 'reject') => {
    const id = Number(item.idPago || item.id);
    setBusy(id);
    try {
      if (action === 'approve') await b2bService.approvePayment(id); else await b2bService.rejectPayment(id);
      // Refleja el cambio de inmediato: los botones desaparecen sin esperar al refetch.
      setItems(cur => cur.map(x => Number(x.idPago || x.id) === id ? { ...x, estado: action === 'approve' ? 'APROBADO' : 'RECHAZADO', fechaValidacion: new Date().toISOString() } : x));
      void load();
    } catch (e) { Alert.alert('No se pudo actualizar el pago', apiError(e)); void load(); }
    finally { setBusy(null); }
  };

  const open = async (item: any) => {
    const idSolicitud = Number(item.idSolicitud || 0);
    if (!idSolicitud) { setSelected(item); return; }
    try {
      const [requests, catalogo]: [any[], any] = await Promise.all([b2bService.providerRequests(), b2bService.providerProducts().catch(() => [])]);
      const request = requests.find(x => Number(x.idSolicitud) === idSolicitud);
      const detalles = enrichDetallesConCatalogo(request?.detalles || item.detalles || [], Array.isArray(catalogo) ? catalogo : catalogo?.data || []);
      setSelected(request ? { ...item, ...request, detalles } : item);
    } catch { setSelected(item); }
  };

  const counts = useMemo(() => ({
    todos: items.length,
    pendientes: items.filter(x => estadoPago(x) === 'VALIDANDO').length,
    aprobados: items.filter(x => estadoPago(x) === 'APROBADO').length,
    rechazados: items.filter(x => estadoPago(x) === 'RECHAZADO').length,
  }), [items]);

  const data = useMemo(() => items.filter(x => {
    const e = estadoPago(x);
    const okF = filter === 'todos' || (filter === 'pendientes' && e === 'VALIDANDO') || (filter === 'aprobados' && e === 'APROBADO') || (filter === 'rechazados' && e === 'RECHAZADO');
    return okF && matches(q, code(x), x.nombreEmpresa, x.codigoOperacion, x.idSolicitud, x.entidad);
  }), [items, filter, q]);

  if (loading) return <Loading />;
  return <>
    <FlatList style={styles.root} data={data} keyExtractor={(item, index) => String(item.idPago || item.id || index)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
      contentContainerStyle={styles.list}
      ListHeaderComponent={<View style={styles.header}>
        <SectionIntro title="Validación de pagos" detail="Confirma que el monto y el código de operación coinciden con tu cuenta." />
        <SearchBar value={q} onChangeText={setQ} placeholder="Buscar por código, empresa u operación" />
        <FilterChips value={filter} onChange={setFilter} options={[
          { key: 'pendientes', label: 'Por validar', count: counts.pendientes },
          { key: 'aprobados', label: 'Aprobados', count: counts.aprobados },
          { key: 'rechazados', label: 'Rechazados', count: counts.rechazados },
          { key: 'todos', label: 'Todos', count: counts.todos },
        ]} />
        {error ? <ErrorState detail={error} onRetry={() => void load()} /> : null}
      </View>}
      ListEmptyComponent={error ? null : <EmptyState title={filter === 'pendientes' ? 'Nada por validar' : 'Sin pagos'} detail={filter === 'pendientes' ? 'Cuando un cliente envíe su comprobante aparecerá aquí.' : 'No hay pagos en este filtro.'} />}
      renderItem={({ item }) => {
        const e = estadoPago(item), id = Number(item.idPago || item.id), canValidate = e === 'VALIDANDO';
        return <EntityCard onPress={() => void open(item)} title={code(item)} subtitle={item.nombreEmpresa || item.nombreClienteEmpresa || 'Cliente'}
          icon="card-outline" status={<StatusChip estado={e} label={etiqueta[e] || undefined} />}
          amount={money(item.totalSolicitud ?? item.monto ?? item.total)}
          meta={[
            { icon: 'swap-horizontal-outline', value: [item.metodo, item.entidad].filter(Boolean).join(' · ') },
            { icon: 'barcode-outline', label: 'Op.', value: item.codigoOperacion },
            { icon: 'document-text-outline', label: 'Solicitud', value: item.idSolicitud ? `#${item.idSolicitud}` : '' },
            { icon: 'calendar-outline', value: dateShort(item.fechaPago) },
          ]}>
          {voucher(item) ? <Button title="Ver comprobante" variant="secondary" onPress={() => void Linking.openURL(voucher(item))} /> : null}
          {canValidate ? <View style={styles.actions}>
            <Button style={styles.flex} title="Rechazar" variant="danger" disabled={busy === id} onPress={() => confirm('Rechazar pago', 'El cliente deberá registrar un nuevo pago.', () => void change(item, 'reject'))} />
            <Button style={styles.flex} title="Aprobar pago" loading={busy === id} onPress={() => confirm('Aprobar pago', `¿Confirmas que recibiste ${money(item.totalSolicitud ?? item.monto)}?`, () => void change(item, 'approve'))} />
          </View> : <ResolvedNote tone={e === 'APROBADO' ? 'success' : 'danger'}
            title={e === 'APROBADO' ? 'Pago aprobado' : e === 'RECHAZADO' ? 'Pago rechazado' : 'Sin acciones'}
            detail={e === 'APROBADO' ? 'El pedido pasó a Entregas para su preparación.' : e === 'RECHAZADO' ? 'El cliente fue notificado para reenviar el pago.' : undefined} />}
        </EntityCard>;
      }} />
    <RequestDetailModal item={selected} visible={!!selected} onClose={() => setSelected(null)} />
  </>;
}
const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  list: { padding: spacing.md, gap: 12, paddingBottom: 120 },
  header: { gap: 12, marginBottom: 4 },
  actions: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
}));
