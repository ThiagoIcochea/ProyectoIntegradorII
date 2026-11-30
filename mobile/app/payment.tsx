import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, EmptyState, ErrorState, Input, Loading } from '@/components/ui';
import { BottomBar, FlowSteps, ScreenHeader } from '@/components/screen';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { apiError, withRetry } from '@/services/api';

export default function Payment() {
  const { id, providerId } = useLocalSearchParams<{ id: string; providerId: string }>();
  const styles = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const [methods, setMethods] = useState<any[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<any>(null);
  const [file, setFile] = useState<any>(null);
  const [operationCode, setOperationCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try { setMethods(await withRetry(() => b2bService.paymentMethods(Number(providerId)))); }
    catch (e) { setLoadError(apiError(e, 'No se pudieron cargar los métodos de pago.')); setMethods([]); }
  }, [providerId]);
  useEffect(() => { void load(); }, [load]);

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    if (!result.canceled) { setFile(result.assets[0]); setFormError(null); }
  };
  const pay = async () => {
    if (!selected) return setFormError('Elige el método con el que pagaste.');
    if (!operationCode.trim()) return setFormError('Ingresa el número de operación del comprobante.');
    if (!file) return setFormError('Adjunta la foto o PDF del comprobante.');
    setSaving(true); setFormError(null);
    try {
      const body = new FormData();
      body.append('archivo', { uri: file.uri, name: file.name || 'comprobante', type: file.mimeType || 'application/octet-stream' } as any);
      body.append('codigoOperacion', operationCode.trim());
      body.append('entidad', String(selected.entidad || selected.banco || selected.nombreEntidad || ''));
      body.append('metodo', String(selected.tipo || selected.metodo || ''));
      await b2bService.payRequest(Number(id), body);
      setDone(true);
    } catch (e) {
      setFormError(apiError(e, 'No se pudo registrar el pago.'));
    } finally {
      setSaving(false);
    }
  };

  if (!methods) return <Loading />;

  if (done) return <View style={styles.root}>
    <ScreenHeader title="Pago enviado" onBack={() => router.replace('/(tabs)/requests')} />
    <FlowSteps step={3} />
    <View style={styles.done}>
      <View style={styles.doneIcon}><Ionicons name="checkmark" size={34} color="#22c55e" /></View>
      <Text style={styles.doneTitle}>Comprobante enviado</Text>
      <Text style={styles.copy}>El proveedor validará tu pago. Te avisaremos por correo y podrás seguir el estado de tu pedido.</Text>
      <Button title="Ver seguimiento" onPress={() => router.replace({ pathname: '/request/[id]', params: { id: String(id) } })} />
      <Button title="Ir a mis solicitudes" variant="secondary" onPress={() => router.replace('/(tabs)/requests')} />
    </View>
  </View>;

  return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScreenHeader title="Registrar pago" subtitle={`Solicitud RFQ-2026-${String(id).padStart(4, '0')}`} />
    <FlowSteps step={3} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.copy}>Paga por el medio que prefieras y registra aquí los datos del comprobante.</Text>
      {loadError ? <ErrorState title="No pudimos cargar los métodos de pago" detail={loadError} onRetry={() => { setMethods(null); void load(); }} /> : null}
      <Text style={styles.section}>1. Método de pago</Text>
      {methods.length ? methods.map((x: any, i: number) => {
        const on = selected === x;
        return <Pressable key={String(x.idMetodoPago || x.id || i)} onPress={() => { setSelected(x); setFormError(null); }} accessibilityRole="radio" accessibilityState={{ checked: on }} style={({ pressed }) => [styles.method, on && { borderColor: c.primary, backgroundColor: c.surfaceSoft }, pressed && { opacity: 0.9 }]}>
          <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? c.primary : c.muted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{x.tipo || x.metodo} · {x.entidad || 'Entidad'}</Text>
            <Text style={styles.copy} selectable>{x.numeroCuenta || x.cuenta || 'Cuenta no disponible'}</Text>
          </View>
        </Pressable>;
      }) : !loadError ? <EmptyState title="Sin métodos de pago" detail="El proveedor aún no ha configurado métodos de cobro." /> : null}
      <Text style={styles.section}>2. Datos del comprobante</Text>
      <Input label="Nro. de operación *" value={operationCode} onChangeText={v => { setOperationCode(v); setFormError(null); }} placeholder="Ej. 123456789" autoCapitalize="characters" />
      <Pressable onPress={() => void pick()} style={({ pressed }) => [styles.upload, file && { borderColor: c.viz2, borderStyle: 'solid' }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
        <Ionicons name={file ? 'document-attach' : 'cloud-upload-outline'} size={24} color={file ? c.viz2 : c.muted} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{file ? file.name : 'Adjuntar comprobante'}</Text>
          <Text style={styles.copy}>{file ? 'Toca para cambiar el archivo' : 'Imagen o PDF'}</Text>
        </View>
      </Pressable>
      {formError ? <Text style={styles.error} accessibilityLiveRegion="polite">{formError}</Text> : null}
    </ScrollView>
    <BottomBar>
      <Button title={saving ? 'Enviando…' : 'Enviar pago'} onPress={() => void pay()} loading={saving} disabled={!methods.length} />
    </BottomBar>
  </KeyboardAvoidingView>;
}
const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: 12 },
  section: { fontSize: 16, fontWeight: '800', color: c.text, marginTop: 4 },
  method: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceRaised },
  name: { fontSize: 15, fontWeight: '800', color: c.text },
  copy: { color: c.muted, lineHeight: 20 },
  upload: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: c.border, backgroundColor: c.surface },
  error: { padding: 10, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.1)', color: c.dangerText, overflow: 'hidden' },
  done: { padding: spacing.lg, gap: 12, alignItems: 'stretch' },
  doneIcon: { alignSelf: 'center', width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(34,197,94,0.14)', marginTop: spacing.lg },
  doneTitle: { textAlign: 'center', fontSize: 22, fontWeight: '800', color: c.text },
}));
