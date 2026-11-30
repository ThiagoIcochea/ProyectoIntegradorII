import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Button, EmptyState, ErrorState, Loading, confirm } from '@/components/ui';
import { RequestDetailModal } from '@/components/request-detail-modal';
import { EntityCard, FilterChips, ResolvedNote, SearchBar, SectionIntro, StatusChip, dateShort, matches, money } from '@/components/entity';
import { spacing } from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { useAuth } from '@/hooks/use-auth';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';
import { enrichDetallesConCatalogo, estadoLabel, isTerminalEstado, normalizeEstado } from '@/utils/solicitud';

const state = (value: any) => normalizeEstado(value || 'PENDIENTE');
const rid = (x: any) => Number(x?.idSolicitud || x?.id || 0);
const rfq = (x: any) => `RFQ-${new Date(x?.fechaCreacion || Date.now()).getFullYear()}-${String(rid(x)).padStart(4, '0')}`;
type Filter = 'accion' | 'curso' | 'todos';

/** Qué ve el proveedor cuando ya no le toca decidir. */
const providerNote = (estado: string): { title: string; detail?: string; tone: 'success' | 'danger' | 'neutral' | 'warning' } => {
  if (estado === 'PEDIDO_APROBADO') return { title: 'Pedido aprobado', detail: 'Esperando que el cliente registre el pago.', tone: 'success' };
  if (estado === 'PAGO_VALIDANDO') return { title: 'Pago por validar', detail: 'Revisa el comprobante en Pagos.', tone: 'warning' };
  if (['CANCELADA', 'PEDIDO_RECHAZADO', 'RECHAZADA'].includes(estado)) return { title: 'Pedido cerrado', detail: 'Fue cancelado o rechazado; no admite más acciones.', tone: 'danger' };
  if (['ENTREGADA', 'COMPLETADA'].includes(estado)) return { title: 'Pedido entregado', tone: 'success' };
  return { title: 'En proceso', detail: 'Continúa en Entregas.', tone: 'neutral' };
};

export default function Requests() {
  const { session } = useAuth();
  const styles = useStyles();
  const isProvider = session?.role === 'PROVEEDOR', isClient = session?.role === 'CLIENTE';
  const [items, setItems] = useState<any[]>([]), [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<any>(null), [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState(''), [filter, setFilter] = useState<Filter>(isProvider ? 'accion' : 'todos');

  const load = useCallback(async () => {
    setError(null);
    try {
      const data: any[] = isProvider ? await b2bService.providerRequests() : session?.role === 'ADMIN' ? await b2bService.adminRequests() : await b2bService.myRequests();
      setItems(isClient ? data.filter(x => !isTerminalEstado(x.estado)) : data);
    } catch (e) { setError(apiError(e)); }
    finally { setLoading(false); setRefreshing(false); }
  }, [isProvider, isClient, session?.role]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setFilter(isProvider ? 'accion' : 'todos'); }, [isProvider]);

  /** Aplica el nuevo estado al instante (los botones desaparecen) y luego sincroniza. */
  const action = async (key: string, fn: () => Promise<unknown>, requestId: number, nuevoEstado?: string) => {
    setBusy(key);
    try {
      await fn();
      if (nuevoEstado) setItems(cur => cur.map(x => rid(x) === requestId ? { ...x, estado: nuevoEstado } : x));
      void load();
    } catch (e) { Alert.alert('No se pudo completar', apiError(e)); void load(); }
    finally { setBusy(null); }
  };

  const open = async (item: any) => {
    try {
      let catalogo: any[] = []; let codigoRecepcion: string | undefined;
      if (isProvider) { const r: any = await b2bService.providerProducts().catch(() => []); catalogo = Array.isArray(r) ? r : r?.data || []; }
      else if (isClient) {
        const [cat, tracking] = await Promise.all([b2bService.catalog({ categorias: null, marcas: null, precioMin: null, precioMax: null, especificaciones: [] }).catch(() => []), b2bService.requestTracking(rid(item)).catch(() => null)]);
        catalogo = cat; codigoRecepcion = (tracking as any)?.codigoRecepcion;
      }
      setSelected({ ...item, codigoRecepcion: codigoRecepcion || item.codigoRecepcion, detalles: enrichDetallesConCatalogo(item.detalles || [], catalogo) });
    } catch { setSelected(item); }
  };

  const needsAction = (x: any) => isProvider ? state(x.estado) === 'PAGO_PENDIENTE' : state(x.estado) === 'PEDIDO_APROBADO';
  const counts = useMemo(() => ({ accion: items.filter(needsAction).length, curso: items.filter(x => !isTerminalEstado(x.estado)).length, todos: items.length }), [items]);
  const data = useMemo(() => items.filter(x => (filter === 'todos' || (filter === 'accion' ? needsAction(x) : !isTerminalEstado(x.estado)))
    && matches(q, rfq(x), x.nombreProveedor, x.nombreCliente, x.nombreEmpresa, estadoLabel(x.estado))), [items, filter, q]);

  if (loading) return <Loading />;
  return <>
    <FlatList style={styles.root} contentContainerStyle={styles.list} data={data} keyExtractor={(item, index) => String(rid(item) || index)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
      ListHeaderComponent={<View style={styles.header}>
        <SectionIntro title={isClient ? 'Mis solicitudes activas' : 'Solicitudes'} detail={isProvider ? 'Aprueba o rechaza los pedidos nuevos. Toca una tarjeta para ver el detalle.' : 'Toca una tarjeta para ver productos, contacto y fechas.'} />
        <SearchBar value={q} onChangeText={setQ} placeholder={isClient ? 'Buscar proveedor o RFQ' : 'Buscar cliente, empresa o RFQ'} />
        <FilterChips value={filter} onChange={setFilter} options={[
          { key: 'accion', label: isProvider ? 'Por decidir' : 'Por pagar', count: counts.accion },
          { key: 'curso', label: 'En curso', count: counts.curso },
          { key: 'todos', label: 'Todas', count: counts.todos },
        ]} />
        {error ? <ErrorState detail={error} onRetry={() => void load()} /> : null}
      </View>}
      ListEmptyComponent={error ? null : <EmptyState title={filter === 'accion' ? 'Nada pendiente' : 'No hay solicitudes'} detail={isClient ? 'Las completadas, entregadas y canceladas aparecen en Historial.' : 'No hay solicitudes en este filtro.'} />}
      renderItem={({ item }) => {
        const requestId = rid(item), current = state(item.estado), payable = current === 'PEDIDO_APROBADO', providerCanProcess = current === 'PAGO_PENDIENTE';
        const note = providerNote(current);
        return <EntityCard onPress={() => void open(item)} initials={item.nombreProveedor || item.nombreEmpresa || item.nombreCliente}
          title={(isClient ? item.nombreProveedor || item.proveedor : item.nombreEmpresa || item.nombreCliente) || rfq(item)}
          subtitle={`${rfq(item)} · ${dateShort(item.fechaCreacion)}`}
          status={<StatusChip estado={current} label={estadoLabel(item.estado)} />}
          amount={money(item.total)}
          meta={isProvider ? [{ icon: 'person-outline', value: item.nombreCliente }, { icon: 'location-outline', value: item.direccionEnvio }] : undefined}>
          {isClient ? <View style={styles.actions}>
            <Button style={styles.flex} title="Tracking" variant="secondary" onPress={() => router.push(`/request/${requestId}`)} />
            {payable ? <Button style={styles.flex} title="Pagar" onPress={() => router.push(`/payment?id=${requestId}&providerId=${item.idProveedor || item.proveedorId || ''}` as never)} /> : null}
            {['PAGO_PENDIENTE', 'PEDIDO_APROBADO'].includes(current) ? <Button style={styles.flex} title="Cancelar" variant="danger" loading={busy === `c-${requestId}`} onPress={() => confirm('Cancelar solicitud', 'No podrás revertir esta acción.', () => void action(`c-${requestId}`, () => b2bService.cancelRequest(requestId), requestId, 'CANCELADA'))} /> : null}
          </View> : isProvider ? (providerCanProcess ? <View style={styles.actions}>
            <Button style={styles.flex} title="Rechazar" variant="danger" disabled={!!busy} loading={busy === `r-${requestId}`} onPress={() => confirm('Rechazar pedido', 'El cliente será notificado y la solicitud se cerrará.', () => void action(`r-${requestId}`, () => b2bService.rejectRequest(requestId, 'Rechazado desde móvil'), requestId, 'PEDIDO_RECHAZADO'))} />
            <Button style={styles.flex} title="Aprobar pedido" disabled={!!busy} loading={busy === `a-${requestId}`} onPress={() => void action(`a-${requestId}`, () => b2bService.approveRequest(requestId), requestId, 'PEDIDO_APROBADO')} />
          </View> : <ResolvedNote title={note.title} detail={note.detail} tone={note.tone} />) : null}
        </EntityCard>;
      }} />
    <RequestDetailModal item={selected} visible={!!selected} onClose={() => setSelected(null)} isClient={isClient} />
  </>;
}
const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  list: { padding: spacing.md, gap: 12, paddingBottom: 120 },
  header: { gap: 12, marginBottom: 4 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  flex: { flex: 1, minWidth: 110 },
}));
