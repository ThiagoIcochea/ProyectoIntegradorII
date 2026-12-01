import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from 'expo-router';
import { Button, Card, EmptyState, ErrorState, Input, Loading, confirm } from '@/components/ui';
import { RequestDetailModal } from '@/components/request-detail-modal';
import { ScreenHeader } from '@/components/screen';
import { EntityCard, FilterChips, ResolvedNote, SearchBar, SectionIntro, StatusChip, dateShort, matches, money } from '@/components/entity';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { useAuth } from '@/hooks/use-auth';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';
import { authService } from '@/services/auth.service';
import { storage } from '@/services/storage';
import { router } from 'expo-router';
import { enrichDetallesConCatalogo, estadoLabel, normalizeEstado } from '@/utils/solicitud';

type Section = 'requests' | 'payments' | 'deliveries' | 'claims' | 'products' | 'api' | 'plans';
type ClaimAction = 'MANTENER' | 'AVANZAR' | 'RETROCEDER' | 'CAMBIAR_ESTADO' | 'CANCELAR';
const id = (x: any) => Number(x?.idSolicitud || x?.solicitud?.idSolicitud || 0);
const rfq = (x: any) => `RFQ-${new Date(x?.fechaCreacion || Date.now()).getFullYear()}-${String(id(x)).padStart(4, '0')}`;

/** Igual que la web (Entregas) y el backend: Pagado → En preparación → En camino → Entregado. */
const NEXT: Record<string, { value: string; label: string; icon: keyof typeof Ionicons.glyphMap }[]> = {
  PAGADA: [{ value: 'EN_PREPARACION', label: 'Pasar a En preparación', icon: 'cube-outline' }],
  EN_PREPARACION: [{ value: 'EN_CAMINO', label: 'Pasar a En camino', icon: 'car-outline' }],
  EN_CAMINO: [{ value: 'ENTREGADA', label: 'Marcar como Entregado', icon: 'checkmark-done-outline' }],
};
const STEPS = ['PAGADA', 'EN_PREPARACION', 'EN_CAMINO', 'ENTREGADA'];
const STEP_LABEL = ['Pagado', 'Preparación', 'En camino', 'Entregado'];
const nextClaim = (x: any) => normalizeEstado(x?.estado) === 'ABIERTO' ? ['EN_REVISION'] : normalizeEstado(x?.estado) === 'EN_REVISION' ? ['RESUELTO', 'RECHAZADO'] : [];
const proof = (x: any) => x?.evidenciaUrl || x?.evidencia_url || x?.adjuntoUrl || x?.archivoUrl;
/** El backend compara el código con .equals() sensible a mayúsculas: solo trim + mayúsculas, el guion es parte del valor. */
const normalizeCode = (v: string) => v.trim().toUpperCase().replace(/\s/g, '');
const ACTION_LABEL: Record<ClaimAction, string> = { MANTENER: 'Mantener', AVANZAR: 'Avanzar', RETROCEDER: 'Retroceder', CAMBIAR_ESTADO: 'Otro estado', CANCELAR: 'Cancelar pedido' };
/** Igual que la web (claims.getEstadosDestino) y el backend (ReclamoService.DESTINOS_RECLAMO). */
const CLAIM_TARGETS = [
  { key: 'EN_PREPARACION', label: 'En preparación' },
  { key: 'EN_CAMINO', label: 'En camino' },
  { key: 'ENTREGADA', label: 'Entregado' },
  { key: 'COMPLETADA', label: 'Completada' },
];
/** El código solo se pide al entregar por primera vez (igual que la web). */
/** Reenvío tras una entrega: el backend genera un código nuevo (igual aviso que la web). */
const isReshipment = (claimState: string, action: ClaimAction, target: string, estadoSolicitud: unknown) => {
  if (!['RESUELTO', 'RECHAZADO'].includes(claimState)) return false;
  const actual = normalizeEstado(estadoSolicitud);
  const destino = action === 'CAMBIAR_ESTADO' ? target : action === 'RETROCEDER' && actual === 'ENTREGADA' ? 'EN_CAMINO' : '';
  return ['ENTREGADA', 'COMPLETADA'].includes(actual) && ['EN_PREPARACION', 'EN_CAMINO'].includes(destino);
};
const needsDeliveryCode = (claimState: string, action: ClaimAction, target: string, estadoSolicitud: unknown) => {
  if (!['RESUELTO', 'RECHAZADO'].includes(claimState)) return false;
  const actual = normalizeEstado(estadoSolicitud);
  if (action === 'AVANZAR') return actual === 'EN_CAMINO';
  if (action === 'CAMBIAR_ESTADO') return ['ENTREGADA', 'COMPLETADA'].includes(target) && !['ENTREGADA', 'COMPLETADA'].includes(actual);
  return false;
};

function Progress({ estado }: { estado: string }) {
  const s = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const idx = STEPS.indexOf(estado);
  if (idx < 0) return null;
  return <View style={s.progress} accessibilityLabel={`Progreso: ${STEP_LABEL[idx]}`}>
    {STEPS.map((st, i) => <View key={st} style={s.progressStep}>
      <View style={[s.progressBar, { backgroundColor: i <= idx ? c.viz2 : c.border }]} />
      <Text style={[s.progressText, i <= idx && { color: c.text }]} numberOfLines={1}>{STEP_LABEL[i]}</Text>
    </View>)}
  </View>;
}

export default function ProviderOperations({ initialSection = 'plans' }: { initialSection?: Section }) {
  const { session } = useAuth();
  const styles = useStyles();
  const navigation = useNavigation();
  const inTabs = (navigation.getState() as any)?.type === 'tab';
  const [section] = useState<Section>(initialSection);
  const [items, setItems] = useState<any[]>([]), [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<any>(null), [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState(''), [filter, setFilter] = useState<'activos' | 'cerrados' | 'todos'>('activos');
  const [config, setConfig] = useState<any>({ apiUrl: '', apiTipo: 'REST', apiToken: '' }), [saving, setSaving] = useState(false), [testing, setTesting] = useState(false);
  const [subscription, setSubscription] = useState<any>(null), [planId, setPlanId] = useState(1), [months, setMonths] = useState(1);
  const [codeFor, setCodeFor] = useState<number | null>(null), [deliveryCode, setDeliveryCode] = useState('');
  const [claimOpen, setClaimOpen] = useState<number | null>(null), [claimState, setClaimState] = useState(''), [claimAction, setClaimAction] = useState<ClaimAction>('MANTENER'), [resolution, setResolution] = useState(''), [claimCode, setClaimCode] = useState(''), [claimTarget, setClaimTarget] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      if (section === 'api') { const current = await b2bService.providerApi(); setConfig((v: any) => ({ ...v, ...current })); return; }
      if (section === 'plans') {
        const [status, plans] = await Promise.all([b2bService.subscriptionStatus(Number(session?.idUsuario)), b2bService.subscriptionPlans()]);
        setSubscription(status); setItems(plans); setPlanId(Number(status?.idPlan || 1)); return;
      }
      const service = { requests: b2bService.providerRequests, payments: b2bService.providerPayments, deliveries: b2bService.providerDeliveries, claims: b2bService.providerClaims, products: b2bService.providerProducts }[section] as () => Promise<any[]>;
      const result: any = await service();
      setItems(Array.isArray(result) ? result : result?.data || []);
    } catch (e) { setError(apiError(e)); }
    finally { setLoading(false); setRefreshing(false); }
  }, [section, session?.idUsuario]);
  useEffect(() => { void load(); }, [load]);

  const open = async (item: any) => {
    if (!id(item)) { setSelected(item); return; }
    try {
      const [requests, catalogo] = await Promise.all([b2bService.providerRequests(), b2bService.providerProducts().catch(() => [])]);
      const request = (requests as any[]).find(x => id(x) === id(item));
      const detalles = enrichDetallesConCatalogo(request?.detalles || item.detalles || [], Array.isArray(catalogo) ? catalogo : (catalogo as any)?.data || []);
      setSelected({ ...item, ...request, detalles });
    } catch { setSelected(item); }
  };

  const advance = async (item: any, estado: string) => {
    if (estado === 'ENTREGADA' && !deliveryCode.trim()) { setCodeFor(id(item)); return Alert.alert('Código requerido', 'Ingresa el código de recepción que te dio el cliente.'); }
    setBusy(`${id(item)}-${estado}`);
    try {
      await b2bService.updateDelivery(id(item), estado, estado === 'ENTREGADA' ? normalizeCode(deliveryCode) : undefined);
      // Actualiza de inmediato: las acciones del estado anterior desaparecen sin esperar al refetch.
      setItems(cur => cur.map(x => id(x) === id(item) ? { ...x, estado } : x));
      setDeliveryCode(''); setCodeFor(null);
      void load();
    } catch (e) { Alert.alert('No se pudo actualizar', apiError(e)); void load(); }
    finally { setBusy(null); }
  };

  const saveClaim = async (item: any) => {
    if (!claimState) return Alert.alert('Selecciona el nuevo estado');
    if (['RESUELTO', 'RECHAZADO'].includes(claimState) && !resolution.trim()) return Alert.alert('Resolución requerida', 'Describe la solución o el motivo de rechazo.');
    if (['RESUELTO', 'RECHAZADO'].includes(claimState) && claimAction === 'CAMBIAR_ESTADO' && !claimTarget) return Alert.alert('Estado requerido', 'Selecciona el estado al que pasará la solicitud.');
    const codeRequired = needsDeliveryCode(claimState, claimAction, claimTarget, item.estadoSolicitud);
    if (codeRequired && !claimCode.trim()) return Alert.alert('Código requerido', 'Ingresa el código de entrega.');
    setBusy(`claim-${item.idReclamo}`);
    try {
      await b2bService.updateClaim(Number(item.idReclamo), { estado: claimState, resolucion: resolution.trim(), accion: claimAction, codigoEntrega: normalizeCode(claimCode), nuevoEstado: claimAction === 'CAMBIAR_ESTADO' ? claimTarget : undefined });
      setItems(cur => cur.map(x => x.idReclamo === item.idReclamo ? { ...x, estado: claimState, resolucion: resolution.trim() || x.resolucion } : x));
      setClaimState(''); setClaimAction('MANTENER'); setResolution(''); setClaimCode(''); setClaimTarget(''); setClaimOpen(null);
      void load();
    } catch (e) { Alert.alert('No se pudo actualizar el reclamo', apiError(e)); }
    finally { setBusy(null); }
  };

  const saveApi = async () => {
    if (!String(config.apiUrl || '').match(/^https?:\/\/\S+/)) return Alert.alert('Endpoint inválido', 'Ingresa una URL HTTP o HTTPS válida.');
    setSaving(true);
    try {
      const token = await storage.getMfaAction();
      if (!token) {
        const flow = await authService.startMfaChallenge(session?.email || '', 'PROVIDER_API_UPDATE', 'email');
        await storage.setMfa({ email: session?.email || '', tempToken: flow.tempToken, purpose: 'PROVIDER_API_UPDATE', expiresInSeconds: flow.expiresInSeconds, method: 'email' });
        router.push('/mfa');
        return;
      }
      await b2bService.updateProviderApi(config, token); await storage.clearMfaAction();
      Alert.alert('Configuración guardada');
    } catch (e) { Alert.alert('No se pudo guardar', apiError(e)); }
    finally { setSaving(false); }
  };
  const testApi = async () => {
    setTesting(true);
    try { const result: any = await b2bService.testProviderApi(); setConfig((x: any) => ({ ...x, ...result })); }
    catch (e) { Alert.alert('No se pudo probar la conexión', apiError(e)); }
    finally { setTesting(false); }
  };
  const choosePlan = async () => {
    const plan = items.find(x => Number(x.idPlan) === planId) || items[0];
    if (Number(plan?.idPlan) === 1) return Alert.alert('Freemium', 'Freemium se activa una sola vez por un mes.');
    try {
      const order = await b2bService.createSubscription({ idUsuario: Number(session?.idUsuario), idPlan: Number(plan.idPlan), meses: months });
      if (order?.approvalUrl) await Linking.openURL(order.approvalUrl); else Alert.alert('No se pudo iniciar el pago');
    } catch (e) { Alert.alert('No se pudo cambiar el plan', apiError(e)); }
  };

  const header = (title: string, subtitle?: string) => inTabs ? null : <ScreenHeader title={title} subtitle={subtitle} fallback="/(tabs)/more" />;

  const closedDelivery = (x: any) => ['ENTREGADA', 'COMPLETADA', 'CANCELADA'].includes(normalizeEstado(x.estado));
  const closedClaim = (x: any) => ['RESUELTO', 'RECHAZADO', 'CERRADO'].includes(normalizeEstado(x.estado));
  const isClosed = section === 'claims' ? closedClaim : closedDelivery;
  const counts = useMemo(() => ({ activos: items.filter(x => !isClosed(x)).length, cerrados: items.filter(isClosed).length, todos: items.length }), [items, section]);
  const data = useMemo(() => items.filter(x => (filter === 'todos' || (filter === 'activos' ? !isClosed(x) : isClosed(x)))
    && matches(q, rfq(x), x.nombreCliente, x.nombreEmpresa, x.descripcion, x.tipo, x.direccionEnvio)), [items, filter, q, section]);

  if (loading) return <Loading />;

  if (section === 'plans') {
    const plan = items.find(x => Number(x.idPlan) === planId) || items[0];
    const amount = plan?.precios?.find((x: any) => Number(x.periodoMeses) === months) || plan?.precios?.[0];
    const currentId = Number(subscription?.idPlan || 1);
    return <View style={styles.root}>{header('Planes y beneficios', 'Mejora tu visibilidad ante clientes')}
      <ScrollView contentContainerStyle={styles.list}>
        {error ? <ErrorState detail={error} onRetry={() => void load()} /> : null}
        <EntityCard icon="ribbon-outline" title={`Plan actual: ${subscription?.nombrePlan || subscription?.plan || 'Freemium'}`} subtitle={subscription?.mensaje || 'Freemium es válido únicamente por el primer mes.'} status={<StatusChip estado={subscription?.estado || 'ACTIVO'} />} />
        <Text style={styles.label}>Elige un plan</Text>
        {items.map((item: any) => {
          const on = Number(item.idPlan) === planId;
          return <Pressable key={item.idPlan} onPress={() => setPlanId(Number(item.idPlan))} accessibilityRole="radio" accessibilityState={{ selected: on }}>
            <EntityCard selected={on} icon={on ? 'radio-button-on' : 'radio-button-off'} title={item.nombre} subtitle={Number(item.idPlan) === currentId ? 'Tu plan actual' : undefined}
              meta={[{ value: item.descripcion }]} />
          </Pressable>;
        })}
        <Card>
          <Text style={styles.name}>Periodo de facturación</Text>
          <FilterChips value={String(months)} onChange={v => setMonths(Number(v))} options={[1, 3, 6].map(v => ({ key: String(v), label: `${v} ${v === 1 ? 'mes' : 'meses'}` }))} />
          <View style={styles.totalRow}><Text style={styles.detail}>Total</Text><Text style={styles.total}>{Number(plan?.idPlan) === 1 ? 'Gratis' : money(amount?.precio)}</Text></View>
          {Number(plan?.idPlan) === 1 ? <ResolvedNote title="Freemium" detail="No se puede reactivar tras vencer." /> : <Button title="Continuar a PayPal" onPress={() => void choosePlan()} />}
        </Card>
      </ScrollView>
    </View>;
  }

  if (section === 'api') {
    const estado = String(config.estadoConexion || config.estadoApi || 'Sin probar');
    return <View style={styles.root}>{header('Configuración API', 'Sincroniza tu catálogo y stock')}
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {error ? <ErrorState detail={error} onRetry={() => void load()} /> : null}
        <EntityCard icon="pulse-outline" title="Estado de sincronización" subtitle={config.descripcion || 'Configura un endpoint para comenzar.'} status={<StatusChip estado={estado} label={estado} />}>
          <View style={styles.actions}>
            <Button style={styles.flex} title="Probar conexión" variant="secondary" loading={testing} onPress={() => void testApi()} />
            <Button style={styles.flex} title="Actualizar" variant="secondary" onPress={() => { setRefreshing(true); void load(); }} />
          </View>
        </EntityCard>
        <Card>
          <Text style={styles.name}>Endpoint</Text>
          <Input label="URL del endpoint" value={String(config.apiUrl || '')} onChangeText={v => setConfig((x: any) => ({ ...x, apiUrl: v }))} autoCapitalize="none" keyboardType="url" placeholder="https://api.tuempresa.com/catalogo" />
          <Text style={styles.label}>Tipo de API</Text>
          <FilterChips value={String(config.apiTipo || 'REST').toUpperCase()} onChange={v => setConfig((x: any) => ({ ...x, apiTipo: v }))} options={['REST', 'GRAPHQL', 'WEBHOOK'].map(k => ({ key: k, label: k }))} />
          <Input label="API Key / Token (opcional)" value={String(config.apiToken || '')} onChangeText={v => setConfig((x: any) => ({ ...x, apiToken: v }))} secureTextEntry autoCapitalize="none" />
          <Text style={styles.hint}>Guardar requiere verificación MFA por correo.</Text>
          <Button title="Guardar configuración" loading={saving} onPress={() => void saveApi()} />
        </Card>
      </ScrollView>
    </View>;
  }

  const isClaims = section === 'claims';
  return <View style={styles.root}>{header(isClaims ? 'Reclamos' : 'Entregas', isClaims ? 'Atiende y resuelve reclamos' : 'Avanza cada pedido hasta su entrega')}
    <FlatList data={data} contentContainerStyle={styles.list} keyExtractor={(item, i) => `${section}-${item.idReclamo || id(item) || i}`}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
      ListHeaderComponent={<View style={styles.headerBox}>
        {inTabs ? <SectionIntro title={isClaims ? 'Reclamos' : 'Entregas'} detail={isClaims ? 'Revisa la evidencia y registra una resolución completa.' : 'Solo se muestran las acciones válidas para el estado actual.'} /> : null}
        <SearchBar value={q} onChangeText={setQ} placeholder={isClaims ? 'Buscar cliente, tipo o descripción' : 'Buscar RFQ, cliente o dirección'} />
        <FilterChips value={filter} onChange={setFilter} options={[
          { key: 'activos', label: isClaims ? 'Abiertos' : 'En curso', count: counts.activos },
          { key: 'cerrados', label: isClaims ? 'Cerrados' : 'Finalizados', count: counts.cerrados },
          { key: 'todos', label: 'Todos', count: counts.todos },
        ]} />
        {error ? <ErrorState detail={error} onRetry={() => void load()} /> : null}
      </View>}
      ListEmptyComponent={error ? null : <EmptyState title={filter === 'activos' ? (isClaims ? 'Sin reclamos abiertos' : 'Sin entregas en curso') : 'Sin registros'} detail="No hay información en este filtro." />}
      renderItem={({ item }) => {
        if (isClaims) {
          const options = nextClaim(item), open_ = claimOpen === item.idReclamo, requiresCode = needsDeliveryCode(claimState, claimAction, claimTarget, item.estadoSolicitud);
          return <EntityCard onPress={() => void open(item)} icon="alert-circle-outline" title={String(item.tipo || 'Reclamo').replaceAll('_', ' ')}
            subtitle={[item.nombreCliente, item.nombreEmpresa].filter(Boolean).join(' · ')} status={<StatusChip estado={item.estado} />}
            meta={[{ icon: 'document-text-outline', value: id(item) ? rfq(item) : '' }, { icon: 'calendar-outline', value: dateShort(item.fechaCreacion || item.fecha) }, { icon: 'location-outline', value: item.direccionEnvio }]}>
            {item.descripcion ? <Text style={styles.body}>{item.descripcion}</Text> : null}
            {Array.isArray(item.historial) && item.historial.length ? <View style={styles.timeline}>{item.historial.map((ev: any, i: number) => <Text key={i} style={styles.timelineItem}>• {estadoLabel(ev.estado)}{ev.descripcion ? ` — ${ev.descripcion}` : ''}</Text>)}</View> : null}
            {proof(item) ? <Button title="Ver evidencia" variant="secondary" onPress={() => void Linking.openURL(proof(item))} /> : null}
            {item.resolucion ? <ResolvedNote tone={normalizeEstado(item.estado) === 'RECHAZADO' ? 'danger' : 'success'} title="Resolución" detail={item.resolucion} /> : null}
            {!options.length ? (!item.resolucion ? <ResolvedNote title="Reclamo cerrado" detail="No admite más cambios." /> : null)
              : !open_ ? <View style={styles.actions}>{options.map(v => <Button key={v} style={styles.flex} title={v === 'EN_REVISION' ? 'Pasar a revisión' : v === 'RESUELTO' ? 'Resolver' : 'Rechazar'} variant={v === 'RECHAZADO' ? 'danger' : v === 'EN_REVISION' ? 'primary' : 'secondary'}
                onPress={() => { setClaimOpen(item.idReclamo); setClaimState(v); setClaimAction('MANTENER'); setResolution(''); setClaimCode(''); setClaimTarget(''); }} />)}</View>
              : <View style={styles.form}>
                <Text style={styles.label}>Nuevo estado: {claimState === 'EN_REVISION' ? 'En revisión' : claimState === 'RESUELTO' ? 'Resuelto' : 'Rechazado'}</Text>
                <Input label="Resolución / motivo" value={resolution} onChangeText={setResolution} multiline placeholder="Describe la revisión, solución o motivo" />
                {['RESUELTO', 'RECHAZADO'].includes(claimState) ? <><Text style={styles.label}>Acción sobre el pedido</Text>
                  <FilterChips value={claimAction} onChange={setClaimAction} options={(['MANTENER', 'RETROCEDER', 'AVANZAR', 'CAMBIAR_ESTADO', 'CANCELAR'] as ClaimAction[]).map(a => ({ key: a, label: ACTION_LABEL[a] }))} /></> : null}
                {claimAction === 'CAMBIAR_ESTADO' && ['RESUELTO', 'RECHAZADO'].includes(claimState) ? <><Text style={styles.label}>Pasar la solicitud a</Text>
                  <FilterChips value={claimTarget} onChange={setClaimTarget} options={CLAIM_TARGETS.filter(t => t.key !== normalizeEstado(item.estadoSolicitud))} /></> : null}
                {isReshipment(claimState, claimAction, claimTarget, item.estadoSolicitud) ? <ResolvedNote tone="info" title="Reenvío" detail="Se generará un nuevo código de recepción y el cliente lo verá en su seguimiento." /> : null}
                {requiresCode ? <Input label="Código de entrega" value={claimCode} onChangeText={setClaimCode} autoCapitalize="characters" placeholder="Ej. NP-482913" /> : null}
                <View style={styles.actions}>
                  <Button style={styles.flex} title="Cancelar" variant="secondary" onPress={() => setClaimOpen(null)} />
                  <Button style={styles.flex} title="Guardar" loading={busy === `claim-${item.idReclamo}`} onPress={() => void saveClaim(item)} />
                </View>
              </View>}
          </EntityCard>;
        }
        const estado = normalizeEstado(item.estado), next = NEXT[estado] || [];
        return <EntityCard onPress={() => void open(item)} initials={item.nombreEmpresa || item.nombreCliente} title={rfq(item)}
          subtitle={[item.nombreEmpresa, item.nombreCliente].filter(Boolean).join(' · ')} status={<StatusChip estado={estado} label={estadoLabel(item.estado)} />}
          amount={item.total != null ? money(item.total) : undefined}
          meta={[{ icon: 'location-outline', value: item.direccionEnvio || item.direccion }, { icon: 'call-outline', value: item.telefono }, { icon: 'cube-outline', value: item.cantidadProductos ? `${item.cantidadProductos} productos` : '' }]}>
          <Progress estado={estado} />
          {next.length ? <>
            {next.some(n => n.value === 'ENTREGADA') && codeFor === id(item) ? <Input label="Código de recepción" value={deliveryCode} onChangeText={setDeliveryCode} autoCapitalize="characters" placeholder="Código entregado al cliente" /> : null}
            <View style={styles.actions}>{next.map(n => <Button key={n.value} style={styles.flex} title={n.label} loading={busy === `${id(item)}-${n.value}`}
              onPress={() => {
                if (n.value === 'ENTREGADA' && codeFor !== id(item)) { setCodeFor(id(item)); setDeliveryCode(''); return; }
                void advance(item, n.value);
              }} />)}</View>
          </> : <ResolvedNote tone={estado === 'ENTREGADA' || estado === 'COMPLETADA' ? 'success' : estado === 'CANCELADA' ? 'danger' : 'neutral'}
            title={estado === 'ENTREGADA' || estado === 'COMPLETADA' ? 'Pedido entregado' : estado === 'CANCELADA' ? 'Pedido cancelado' : 'Sin acciones disponibles'}
            detail={['PAGO_VALIDANDO', 'PEDIDO_APROBADO', 'PAGO_PENDIENTE'].includes(estado) ? 'Se habilita cuando el pago esté aprobado.' : undefined} />}
        </EntityCard>;
      }} />
    <RequestDetailModal item={selected} visible={!!selected} onClose={() => setSelected(null)} />
  </View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  list: { padding: spacing.md, gap: 12, paddingBottom: 120 },
  headerBox: { gap: 12, marginBottom: 4 },
  name: { fontSize: 16, fontWeight: '800', color: c.text },
  detail: { color: c.muted },
  body: { color: c.textSoft, fontSize: 14, lineHeight: 20 },
  hint: { color: c.muted, fontSize: 12.5 },
  label: { color: c.muted, fontSize: 12.5, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  flex: { flex: 1, minWidth: 130 },
  form: { gap: 10 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  total: { color: c.text, fontSize: 22, fontWeight: '900' },
  timeline: { gap: 4, paddingLeft: 2 },
  timelineItem: { color: c.muted, fontSize: 13 },
  progress: { flexDirection: 'row', gap: 6 },
  progressStep: { flex: 1, gap: 4 },
  progressBar: { height: 4, borderRadius: 2 },
  progressText: { color: c.muted, fontSize: 10.5, fontWeight: '700' },
}));
