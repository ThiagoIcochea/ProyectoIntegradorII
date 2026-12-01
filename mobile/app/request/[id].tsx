import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { BackButton, Button, Card, ErrorState, Input, Loading } from '@/components/ui';
import { spacing } from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { ScreenHeader } from '@/components/screen';
import { apiError, withRetry } from '@/services/api';
import { b2bService } from '@/services/b2b.service';
import { estadoLabel, normalizeEstado } from '@/utils/solicitud';
import { FilterChips, ResolvedNote } from '@/components/entity';

const CLAIM_LABEL: Record<string, string> = { DEMORA: 'Demora', CANCELACION: 'Cancelación', ENTREGA_INCOMPLETA: 'Entrega incompleta' };

const normalize = normalizeEstado;
const label = (value: unknown) => value ? estadoLabel(value) : 'En proceso';

export default function RequestTracking() {
  const { id, claim } = useLocalSearchParams<{ id: string; claim?: string }>(); const styles = useStyles();
  const scrollRef = useRef<ScrollView>(null); const [sentClaim, setSentClaim] = useState<{ tipo: string; descripcion: string } | null>(null);
  const [tracking, setTracking] = useState<any>(null); const [loading, setLoading] = useState(true);
  const [description, setDescription] = useState(''); const [type, setType] = useState(''); const [evidence, setEvidence] = useState<any>(null); const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(async () => { setLoading(true); setLoadError(null); try { setTracking(await withRetry(() => b2bService.requestTracking(Number(id)))); } catch (e) { setLoadError(apiError(e)); } finally { setLoading(false); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  const types = useMemo(() => { const current = normalize(tracking?.estado); const timeline = Array.isArray(tracking?.timeline) ? tracking.timeline : []; const states = timeline.map((x: any) => normalize(x.estado)); const terminal = ['CANCELADA','RECHAZADA','ENTREGADA','COMPLETADA'].includes(current); const next: string[] = []; if (states.includes('CANCELADA') || ['CANCELADA','RECHAZADA'].includes(current)) next.push('CANCELACION'); if (states.some((x: string) => ['ENTREGADA','COMPLETADA'].includes(x)) || (!terminal && ['EN_PREPARACION','PREPARACION','EN_CAMINO','ENVIADO','PROCESANDO','ACEPTADA','PENDIENTE','SOLICITADA'].includes(current))) next.push('ENTREGA_INCOMPLETA'); const date = tracking?.fechaLimiteEntrega || tracking?.fechaEntregaPrometida || tracking?.fechaEntregaEstimada; if (!terminal && date && Date.now() > new Date(date).getTime()) next.push('DEMORA'); return next; }, [tracking]);
  useEffect(() => { if (!types.includes(type)) setType(types[0] || ''); }, [types, type]);
  // Mismo texto que la web (request-tracking.getDelayClaimHint).
  const hint = types.includes('CANCELACION') ? 'Puedes registrar un reclamo por la cancelación de la orden y dejar constancia del motivo.'
    : types.includes('ENTREGA_INCOMPLETA') ? 'Puedes reportar que la entrega no se realizó como esperabas y decidir si se mantiene el estado o se devuelve a EN PREPARACION.'
    : types.includes('DEMORA') ? 'Se puede abrir un reclamo por demora cuando la entrega supera el tiempo prometido.'
    : 'Solo se permite generar reclamos cuando la orden está cancelada, completada o con demora en la entrega.';
  // Desde Historial → Reclamo (?claim=1) se baja directo al formulario, como el modal de la web.
  useEffect(() => { if (claim === '1' && tracking) setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 350); }, [claim, tracking]);
  const chooseEvidence = async () => { const result = await DocumentPicker.getDocumentAsync({ type:['image/*','application/pdf'], copyToCacheDirectory:true }); if (!result.canceled) setEvidence(result.assets[0]); };
  const submit = async () => { if (!type || !description.trim()) return Alert.alert('Completa el reclamo', 'Selecciona un tipo permitido y describe el inconveniente.'); setSubmitting(true); try { const body = new FormData(); body.append('idSolicitud', String(id)); body.append('tipo', type); body.append('descripcion', description.trim()); body.append('accion', 'MANTENER'); if (evidence) body.append('evidencia', { uri:evidence.uri, name:evidence.name || 'evidencia', type:evidence.mimeType || 'application/octet-stream' } as any); await b2bService.createDelayClaim(body); setSentClaim({ tipo: type, descripcion: description.trim() }); setDescription(''); setEvidence(null); } catch (e) { Alert.alert('No se pudo enviar el reclamo', apiError(e)); } finally { setSubmitting(false); } };
  if (loading) return <Loading/>;
  if (!tracking && loadError) return <View style={{ flex: 1 }}><ScreenHeader title="Seguimiento de solicitud" fallback="/(tabs)/requests" /><View style={{ padding: 16 }}><ErrorState title="No pudimos cargar el seguimiento" detail={loadError} onRetry={() => void load()} /></View></View>;
  return <View style={styles.root}><ScreenHeader title="Seguimiento de solicitud" subtitle={`RFQ-2026-${String(tracking?.idSolicitud || id).padStart(4,'0')}`} fallback="/(tabs)/requests" /><ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"><Card><Text style={styles.state}>{label(tracking?.estado)}</Text><Text style={styles.text}>Solicitud RFQ-{String(tracking?.idSolicitud || id).padStart(4,'0')}</Text><Text style={styles.provider}>{tracking?.proveedor || 'Proveedor pendiente'}</Text><Text style={styles.text}>Total: {tracking?.total == null ? '—' : `S/ ${Number(tracking.total).toFixed(2)}`}</Text><Text style={styles.text}>Dirección: {tracking?.direccion || tracking?.direccionEnvio || 'Pendiente'}</Text>{tracking?.codigoRecepcion?<Text style={styles.code}>Código de recepción: {tracking.codigoRecepcion}</Text>:null}</Card><Card><Text style={styles.section}>Progreso</Text>{Array.isArray(tracking?.timeline) && tracking.timeline.length ? tracking.timeline.map((step:any,index:number) => <View key={`${step.fecha || index}`} style={styles.step}><Text style={styles.stepTitle}>{label(step.estado || step.titulo)}</Text><Text style={styles.text}>{step.descripcion || ''}</Text></View>) : <Text style={styles.text}>Aún no hay eventos de seguimiento.</Text>}</Card>{sentClaim ? <ResolvedNote tone="warning" title={`Reclamo enviado · ${CLAIM_LABEL[sentClaim.tipo] || sentClaim.tipo}`} detail="El proveedor lo revisará; verás la respuesta por correo." />
        : types.length ? <Card><Text style={styles.kicker}>ACCIÓN POSVENTA</Text><Text style={styles.section}>Solicitud de reclamo</Text><Text style={styles.text}>{hint}</Text>
          <Text style={styles.fieldLabel}>Tipo de reclamo</Text>
          <FilterChips value={type} onChange={setType} options={types.map(t => ({ key: t, label: CLAIM_LABEL[t] || t }))} />
          <Input label="Detalle del reclamo *" multiline value={description} onChangeText={setDescription} maxLength={600} placeholder="Describe el inconveniente" />
          <Button title={evidence ? `Evidencia: ${evidence.name}` : 'Adjuntar evidencia (imagen o PDF)'} variant="secondary" onPress={() => void chooseEvidence()} />
          <Button title={submitting ? 'Enviando reclamo...' : 'Enviar solicitud de reclamo'} onPress={() => void submit()} loading={submitting} />
        </Card>
        : claim === '1' ? <ResolvedNote title="Reclamo no disponible" detail={hint} /> : null}<Button title="Actualizar tracking" variant="secondary" onPress={() => void load()}/><Button title="Volver" variant="secondary" onPress={() => router.back()}/></ScrollView></View>;
}
const useStyles = () => useThemedStyles(c => StyleSheet.create({ root:{flex:1,backgroundColor:c.bg}, content:{paddingHorizontal:spacing.md,paddingBottom:spacing.xl,gap:12}, title:{fontSize:25,fontWeight:'800',color:c.text}, section:{fontSize:17,fontWeight:'800',color:c.text}, state:{fontSize:18,fontWeight:'800',color:c.accentText}, provider:{fontWeight:'700',color:c.text}, text:{color:c.muted}, code:{fontWeight:'800',color:c.accentText}, kicker:{color:c.muted,fontSize:11.5,fontWeight:'800',letterSpacing:0.6}, fieldLabel:{color:c.muted,fontSize:12.5,fontWeight:'800',marginTop:4}, step:{borderLeftWidth:2,borderLeftColor:c.primary,paddingLeft:9,gap:2}, stepTitle:{fontWeight:'800',color:c.text} }));
