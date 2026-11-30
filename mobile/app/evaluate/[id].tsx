import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { BackButton, Button, Card, Input, ScreenSkeleton } from '@/components/ui';
import { Stars } from '@/components/charts';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { apiError } from '@/services/api';

/**
 * Evaluación post-entrega. GET /evaluaciones/solicitud/{id} decide si se puede calificar;
 * POST /evaluaciones registra (una sola vez) y deja la solicitud COMPLETADA.
 */
type Category = 'servicio' | 'calidad' | 'tiempo' | 'comunicacion';
const categories: { key: Category; label: string; hint: string }[] = [
  { key: 'servicio', label: 'Atención y servicio', hint: 'Trato y disposición del proveedor' },
  { key: 'calidad', label: 'Calidad del producto', hint: 'Estado y funcionamiento de los equipos' },
  { key: 'tiempo', label: 'Tiempo de entrega', hint: 'Cumplimiento del plazo prometido' },
  { key: 'comunicacion', label: 'Comunicación', hint: 'Claridad y rapidez en sus respuestas' },
];
const words = ['', 'Muy malo', 'Malo', 'Regular', 'Bueno', 'Excelente'];
type Evaluacion = { estrellasServicio: number; estrellasCalidad: number; estrellasTiempo: number; estrellasComunicacion: number; comentario?: string | null };
type Resumen = { idSolicitud: number; codigo: string; proveedor?: string; total?: number; evaluada: boolean; puedeEvaluar: boolean; evaluacion?: Evaluacion | null; cuentaDistinta?: boolean; correoPedido?: string | null };
const avg = (e: Evaluacion) => (e.estrellasServicio + e.estrellasCalidad + e.estrellasTiempo + e.estrellasComunicacion) / 4;
const valueOf = (e: Evaluacion, k: Category) => k === 'servicio' ? e.estrellasServicio : k === 'calidad' ? e.estrellasCalidad : k === 'tiempo' ? e.estrellasTiempo : e.estrellasComunicacion;

function StarRow({ value, onChange, color, muted, label }: { value: number; onChange: (value: number) => void; color: string; muted: string; label: string }) {
  return <View style={{ flexDirection: 'row', gap: 2 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
    {[1, 2, 3, 4, 5].map(star => <Pressable key={star} accessibilityRole="radio" accessibilityState={{ checked: value === star }} accessibilityLabel={`${star} ${star === 1 ? 'estrella' : 'estrellas'}, ${words[star]}`} onPress={() => onChange(star)} hitSlop={4} style={({ pressed }) => ({ padding: 4, transform: [{ scale: pressed ? 0.88 : 1 }] })}>
      <Ionicons name={star <= value ? 'star' : 'star-outline'} size={30} color={star <= value ? color : muted} />
    </Pressable>)}
  </View>;
}

export default function EvaluateRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const requestId = Number(id);
  const styles = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ratings, setRatings] = useState<Record<Category, number>>({ servicio: 0, calidad: 0, tiempo: 0, comunicacion: 0 });
  const [comentario, setComentario] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState<Evaluacion | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try { setResumen(await b2bService.evaluationSummary(requestId)); }
    catch (e) { setLoadError(apiError(e, 'No se pudo cargar la solicitud.')); }
    finally { setLoading(false); }
  }, [requestId]);
  useEffect(() => { void load(); }, [load]);

  const setRating = (key: Category, value: number) => { setRatings(prev => ({ ...prev, [key]: value })); setFormError(null); };
  const complete = categories.every(cat => ratings[cat.key] > 0);

  const submit = async () => {
    if (!complete) { setFormError('Califica las cuatro categorías para enviar tu evaluación.'); return; }
    setSubmitting(true); setFormError(null);
    try {
      const res = await b2bService.registerEvaluation({ idSolicitud: requestId, estrellasServicio: ratings.servicio, estrellasCalidad: ratings.calidad, estrellasTiempo: ratings.tiempo, estrellasComunicacion: ratings.comunicacion, comentario: comentario.trim() });
      setEnviada(res || { estrellasServicio: ratings.servicio, estrellasCalidad: ratings.calidad, estrellasTiempo: ratings.tiempo, estrellasComunicacion: ratings.comunicacion, comentario: comentario.trim() });
    } catch (error) {
      setFormError(apiError(error, 'No se pudo registrar la evaluación.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <ScreenSkeleton variant="detail" />;

  const done = enviada || resumen?.evaluacion || null;
  return <SafeAreaView style={styles.root}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <BackButton />
    <Text style={styles.title}>Evaluar proveedor</Text>
    {resumen?.cuentaDistinta ? <Card style={styles.stateCard}>
      <Ionicons name="person-circle-outline" size={30} color={c.warningText} />
      <Text style={styles.cardTitle}>Este pedido es de otra cuenta</Text>
      <Text style={styles.subtitle}>Solo puede evaluarlo quien recibió el pedido: <Text style={styles.strong}>{resumen.correoPedido || 'la cuenta del cliente'}</Text>. Cierra sesión e ingresa con ese correo.</Text>
      <Button title="Volver al inicio" variant="secondary" onPress={() => router.replace('/(tabs)' as never)} />
    </Card> : null}

    {resumen && !resumen.cuentaDistinta ? <Card style={styles.summary}>
      <View style={styles.summaryIcon}><Ionicons name="business-outline" size={20} color={c.accentText} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.summaryName} numberOfLines={1}>{resumen.proveedor || 'Proveedor'}</Text>
        <Text style={styles.subtitle}>{resumen.codigo}{resumen.total != null ? ` · S/ ${Number(resumen.total).toFixed(2)}` : ''}</Text>
      </View>
    </Card> : null}

    {loadError ? <Card style={styles.stateCard}>
      <Text style={styles.cardTitle}>No pudimos abrir esta evaluación</Text>
      <Text style={styles.subtitle}>{loadError}</Text>
      <Button title="Reintentar" variant="secondary" onPress={() => void load()} />
    </Card> : null}

    {resumen && !resumen.cuentaDistinta && done ? <Card style={styles.stateCard}>
      <View style={styles.doneBadge}><Ionicons name="checkmark" size={26} color="#22c55e" /></View>
      <Text style={styles.cardTitle}>{enviada ? '¡Gracias por tu evaluación!' : 'Ya evaluaste esta solicitud'}</Text>
      <Text style={styles.subtitle}>Calificación general <Text style={styles.strong}>{avg(done).toFixed(1)} de 5</Text>{enviada ? '. La solicitud quedó completada.' : '.'}</Text>
      {categories.map(cat => <View key={cat.key} style={styles.doneRow}><Text style={styles.subtitle}>{cat.label}</Text><Stars value={valueOf(done, cat.key)} size={15} /></View>)}
      {done.comentario ? <Text style={styles.quote}>“{done.comentario}”</Text> : null}
      <Button title="Volver al historial" onPress={() => router.replace('/history' as never)} />
    </Card> : null}

    {resumen && !resumen.cuentaDistinta && !done && !resumen.puedeEvaluar ? <Card style={styles.stateCard}>
      <Text style={styles.cardTitle}>Aún no puedes evaluar esta solicitud</Text>
      <Text style={styles.subtitle}>Podrás calificar al proveedor cuando el pedido figure como entregado.</Text>
      <Button title="Ver seguimiento" variant="secondary" onPress={() => router.replace(`/request/${requestId}` as never)} />
    </Card> : null}

    {resumen && !done && resumen.puedeEvaluar ? <>
      <Card style={styles.card}>
        {categories.map(cat => <View key={cat.key} style={styles.row}>
          <Text style={styles.label}>{cat.label}</Text>
          <Text style={styles.hint}>{ratings[cat.key] ? words[ratings[cat.key]] : cat.hint}</Text>
          <StarRow value={ratings[cat.key]} onChange={value => setRating(cat.key, value)} color={c.star} muted={c.border} label={cat.label} />
        </View>)}
      </Card>
      <Input label="Comentario (opcional)" multiline value={comentario} onChangeText={t => setComentario(t.slice(0, 1000))} placeholder="¿Qué destacarías o qué podría mejorar?" style={styles.textarea} />
      <Text style={styles.counter}>{comentario.length}/1000</Text>
      {formError ? <Text style={styles.error} accessibilityLiveRegion="polite">{formError}</Text> : null}
      <Button title={submitting ? 'Enviando…' : 'Enviar evaluación'} onPress={submit} loading={submitting} />
    </> : null}
    {submitting ? <ActivityIndicator style={{ marginTop: 4 }} color={c.accent} /> : null}
  </ScrollView></SafeAreaView>;
}
const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  title: { fontSize: 25, fontWeight: '800', color: c.text },
  subtitle: { color: c.muted, lineHeight: 20 },
  strong: { color: c.text, fontWeight: '800' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  summaryIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceSoft },
  summaryName: { color: c.text, fontWeight: '800', fontSize: 16 },
  card: { gap: spacing.md },
  row: { gap: 4, paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border },
  label: { fontWeight: '800', color: c.text },
  hint: { color: c.muted, fontSize: 12 },
  textarea: { minHeight: 110, textAlignVertical: 'top', paddingTop: 12 },
  counter: { color: c.muted, fontSize: 12, textAlign: 'right', marginTop: -spacing.sm },
  error: { padding: 10, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.1)', color: c.dangerText, overflow: 'hidden' },
  stateCard: { gap: 10 },
  cardTitle: { color: c.text, fontWeight: '800', fontSize: 17 },
  doneBadge: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(34,197,94,0.14)' },
  doneRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quote: { color: c.text, lineHeight: 20, padding: 12, borderRadius: 12, backgroundColor: c.surfaceSoft, overflow: 'hidden' },
}));
