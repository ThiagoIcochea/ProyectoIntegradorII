import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FadeIn } from '@/components/screen';
import { router } from 'expo-router';
import { AdvertisementsCarousel } from '@/components/advertisements-carousel';
import { Button, Card, ScreenSkeleton } from '@/components/ui';
import { spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/use-auth';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { b2bService } from '@/services/b2b.service';
import ProviderDashboard from '@/app/provider-dashboard';
import AdminOperations from '@/app/admin-operations';

const money = (value: any) => `S/ ${Number(value || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Home() {
  const { session } = useAuth();
  const styles = useStyles();
  const [profile, setProfile] = useState<any>(null);
  const [recommended, setRecommended] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    const [profileResult, recommendationsResult] = await Promise.allSettled([b2bService.profile(), b2bService.recommendations()]);
    if (profileResult.status === 'fulfilled') setProfile(profileResult.value);
    else { try { setProfile(await b2bService.profile()); } catch { /* el saludo usa el correo de la sesión */ } }
    if (recommendationsResult.status === 'fulfilled') {
      const data: any = recommendationsResult.value;
      setRecommended((Array.isArray(data) ? data : data?.data || []).slice(0, 10));
    }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (session?.role === 'ADMIN') return <AdminOperations initialSection="dashboard" />;
  if (session?.role === 'PROVEEDOR') return <ProviderDashboard />;
  if (loading) return <ScreenSkeleton variant="dashboard" />;

  const name = profile?.nombres || profile?.razonSocial || session?.email?.split('@')[0] || 'usuario';
  return <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    <Text style={styles.eyebrow}>PANEL DE COMPRAS</Text>
    <Text style={styles.title}>Hola, {name}</Text>
    <Text style={styles.copy}>Descubre ofertas y prepara tus solicitudes B2B desde un solo lugar.</Text>
    <AdvertisementsCarousel />
    <Text style={styles.section}>Productos más consumidos</Text>
    {recommended.length ? recommended.map((item, index) => {
      const image = item.imagenes?.find((x: any) => x.principal)?.url || item.imagenes?.[0]?.url;
      const price = item.precioDesde ?? item.precioUnitario ?? item.precio;
      const providers = Number(item.proveedores || 0);
      return <FadeIn key={String(item.idProducto || item.id || index)} index={index}>
        <Pressable onPress={() => router.push({ pathname: '/reviews', params: { productId: String(item.idProducto || item.id), product: String(item.producto || item.nombre || 'Producto') } })}
          style={({ pressed }) => [styles.product, pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] }]} accessibilityRole="button"
          accessibilityLabel={`${item.producto || item.nombre}, ${price != null ? 'desde ' + money(price) : 'precio según proveedor'}`}>
          {image ? <Image source={{ uri: image }} style={styles.thumb} /> : <View style={styles.thumb}><Ionicons name="hardware-chip-outline" size={26} color={styles.icon.color} /></View>}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.rank}>#{index + 1} más pedido</Text>
            <Text style={styles.cardTitle} numberOfLines={2}>{item.producto || item.nombre || 'Producto'}</Text>
            <Text style={styles.copy} numberOfLines={1}>{[item.marca, item.categoria].filter(Boolean).join(' · ') || 'Catálogo B2B'}</Text>
            <Text style={styles.price}>{price != null ? `Desde ${money(price)}` : 'Precio según proveedor'}</Text>
            {providers ? <Text style={styles.providers}><Ionicons name="business-outline" size={12} /> {providers} {providers === 1 ? 'proveedor disponible' : 'proveedores disponibles'}</Text> : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={styles.icon.color} />
        </Pressable>
      </FadeIn>;
    }) : <Card><Text style={styles.copy}>Aún no hay productos recomendados disponibles.</Text></Card>}
    <Card><Text style={styles.cardTitle}>Top de proveedores</Text><Text style={styles.copy}>Consulta cumplimiento, satisfacción, tiempo promedio de entrega y reseñas.</Text><Button title="Ver ranking de proveedores" variant="secondary" onPress={() => router.push('/top-providers')} /></Card>
    <Card><Text style={styles.cardTitle}>Mis solicitudes</Text><Text style={styles.copy}>Consulta el estado y seguimiento de tus compras activas.</Text><Button title="Ver solicitudes" onPress={() => router.push('/(tabs)/requests')} /></Card>
  </ScrollView>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: spacing.lg, gap: spacing.md },
  eyebrow: { color: c.accentText, fontSize: 12, fontWeight: '800', letterSpacing: .7, marginBottom: -8 },
  title: { fontSize: 29, fontWeight: '800', color: c.text, letterSpacing: -.7 },
  copy: { color: c.muted, lineHeight: 21 },
  section: { fontSize: 21, fontWeight: '800', color: c.text, marginTop: spacing.sm },
  rank: { alignSelf: 'flex-start', color: c.accentText, fontSize: 11, fontWeight: '800' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: c.text },
  product: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceRaised },
  thumb: { width: 76, height: 76, borderRadius: 12, backgroundColor: c.surfaceSoft, alignItems: 'center', justifyContent: 'center' },
  price: { color: c.text, fontWeight: '800', marginTop: 2 },
  providers: { color: c.successText, fontSize: 12, fontWeight: '700' },
  icon: { color: c.muted },
}));
