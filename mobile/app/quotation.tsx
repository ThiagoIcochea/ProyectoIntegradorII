import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Button, Card, Input, Loading } from '@/components/ui';
import { BottomBar, FlowSteps, ScreenHeader } from '@/components/screen';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import { storage } from '@/services/storage';
import { apiError } from '@/services/api';
import { DeliveryLocationPicker } from '@/components/delivery-location-picker';

const soles = (v: unknown) => `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Quotation() {
  const styles = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const [data, setData] = useState<any>(null);
  const [ruc, setRuc] = useState('');
  const [direccion, setDireccion] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ ruc?: string; direccion?: string; form?: string }>({});
  useEffect(() => { storage.getSelectedProvider<any>().then(setData); }, []);
  if (!data) return <Loading />;

  const provider = data.selected;
  const items = data.cart || [];
  const quotedItems: any[] = Array.isArray(provider?.items) ? provider.items : [];
  const total = Number(provider?.totalCotizacion || provider?.total || 0);
  const subtotal = Number((total / 1.18).toFixed(2));
  const igv = Number((total - subtotal).toFixed(2));
  const days = provider?.tiempoEntregaPromedio ?? provider?.tiempoEntregaDias;

  const submit = async () => {
    const next: typeof errors = {};
    if (!/^(10|20)\d{9}$/.test(ruc)) next.ruc = 'Ingresa un RUC de 11 dígitos que empiece por 10 o 20.';
    if (!direccion.trim()) next.direccion = 'Selecciona en el mapa o escribe la dirección de entrega.';
    setErrors(next);
    if (next.ruc || next.direccion) return;
    setSaving(true);
    try {
      const empresa = await b2bService.createCompany({ ruc });
      const result = await b2bService.createRequest({ idEmpresa: empresa?.idEmpresa, idProveedor: provider?.idProveedor || provider?.id, subtotal, igv, total, direccionEnvio: direccion.trim(), items: items.map((item: any) => ({ idProducto: item.idProducto, cantidad: Number(item.qty), precioUnitario: Number(quotedItems.find((q: any) => Number(q.idProducto) === Number(item.idProducto))?.precioUnitario ?? item.precioReferencia ?? 0) })) });
      await storage.clearCart();
      router.replace(result?.idSolicitud ? { pathname: '/request/[id]', params: { id: String(result.idSolicitud) } } : '/(tabs)/requests');
    } catch (e) {
      setErrors({ form: apiError(e, 'No se pudo crear la solicitud.') });
    } finally {
      setSaving(false);
    }
  };

  return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScreenHeader title="Confirmar cotización" subtitle={provider?.razonSocial || provider?.nombreProveedor || 'Proveedor seleccionado'} fallback="/rfq-results" />
    <FlowSteps step={2} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Card>
        <View style={styles.providerRow}>
          <View style={styles.providerIcon}><Ionicons name="business-outline" size={20} color={c.accentText} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{provider?.razonSocial || provider?.nombreProveedor || 'Proveedor seleccionado'}</Text>
            {days != null ? <Text style={styles.meta}>Entrega estimada en {days} {Number(days) === 1 ? 'día' : 'días'}</Text> : null}
          </View>
          <Button title="Cambiar" variant="secondary" onPress={() => router.back()} style={styles.change} />
        </View>
        <View style={styles.divider} />
        {items.map((item: any) => {
          const quoted = quotedItems.find((q: any) => Number(q.idProducto) === Number(item.idProducto));
          const qty = quoted?.cantidad ?? item.qty;
          const lineTotal = quoted?.subtotal ?? Number(item.precioReferencia || 0) * item.qty;
          const discount = quoted?.tipoDescuento === 'VOLUMEN' ? `Descuento por volumen: ${soles(quoted.valorDescuento)} c/u` : quoted?.tipoDescuento === 'PRODUCTO' ? `Descuento del producto: ${Number(quoted.valorDescuento || 0)}%` : null;
          return <View key={item.idProducto} style={styles.itemBlock}>
            <View style={styles.row}><Text style={styles.text} numberOfLines={2}>{qty}× {item.name}</Text><Text style={styles.amount}>{soles(lineTotal)}</Text></View>
            {discount ? <Text style={styles.discountNote}>{discount}</Text> : null}
          </View>;
        })}
        <View style={styles.divider} />
        <View style={styles.row}><Text style={styles.meta}>Subtotal</Text><Text style={styles.meta}>{soles(subtotal)}</Text></View>
        <View style={styles.row}><Text style={styles.meta}>IGV (18%)</Text><Text style={styles.meta}>{soles(igv)}</Text></View>
      </Card>

      <Text style={styles.section}>Datos de facturación y entrega</Text>
      <Input label="RUC de empresa *" value={ruc} onChangeText={v => { setRuc(v.replace(/\D/g, '').slice(0, 11)); setErrors(e => ({ ...e, ruc: undefined })); }} keyboardType="number-pad" maxLength={11} placeholder="20XXXXXXXXX" error={errors.ruc} />
      <DeliveryLocationPicker onAddressChange={a => { setDireccion(a); setErrors(e => ({ ...e, direccion: undefined })); }} />
      <Input label="Dirección y referencia *" value={direccion} onChangeText={v => { setDireccion(v); setErrors(e => ({ ...e, direccion: undefined })); }} multiline placeholder="Confirma o completa la dirección sugerida por el mapa" error={errors.direccion} />
      {errors.form ? <Text style={styles.error} accessibilityLiveRegion="polite">{errors.form}</Text> : null}
    </ScrollView>
    <BottomBar>
      <View style={styles.row}><Text style={styles.totalLabel}>Total</Text><Text style={styles.total}>{soles(total)}</Text></View>
      <Button title={saving ? 'Creando solicitud…' : 'Crear solicitud'} onPress={submit} loading={saving} />
    </BottomBar>
  </KeyboardAvoidingView>;
}
const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.md },
  providerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  providerIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceSoft },
  change: { minHeight: 38, paddingHorizontal: 12 },
  name: { fontSize: 16, fontWeight: '800', color: c.text },
  meta: { color: c.muted },
  text: { flex: 1, color: c.textSoft },
  amount: { color: c.text, fontWeight: '700', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  divider: { height: 1, backgroundColor: c.border },
  itemBlock: { gap: 2 },
  discountNote: { fontSize: 12, color: c.successText },
  section: { fontSize: 16, fontWeight: '800', color: c.text, marginTop: 4 },
  error: { padding: 10, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.1)', color: c.dangerText, overflow: 'hidden' },
  totalLabel: { color: c.muted, fontWeight: '700' },
  total: { color: c.text, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
}));
