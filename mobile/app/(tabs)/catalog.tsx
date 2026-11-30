import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, ErrorState, Input, Loading } from '@/components/ui';
import { BottomBar, FadeIn, FlowSteps } from '@/components/screen';
import { spacing, paletteFor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import type { Product } from '@/models';
import { apiError, withRetry } from '@/services/api';
import { b2bService } from '@/services/b2b.service';
import { storage } from '@/services/storage';

type CartItem = { idProducto: number; name: string; detail: string; qty: number; precioReferencia?: number | null; categoria?: string; marca?: string };
type Priority = 'BALANCEADO' | 'PRECIO' | 'TIEMPO';
const PRIORITIES: { key: Priority; label: string; hint: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'BALANCEADO', label: 'Equilibrio', hint: 'Precio, tiempo y reputación', icon: 'sparkles-outline' },
  { key: 'PRECIO', label: 'Precio', hint: 'La oferta más barata', icon: 'pricetag-outline' },
  { key: 'TIEMPO', label: 'Rapidez', hint: 'La entrega más corta', icon: 'flash-outline' },
];
const soles = (v: unknown) => `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Catalog() {
  const { search: searchParam } = useLocalSearchParams<{ search?: string }>();
  const s = useStyles();
  const { theme } = useTheme();
  const c = paletteFor(theme);
  const insets = useSafeAreaInsets();
  const [products, setProducts] = useState<Product[]>([]), [cart, setCart] = useState<CartItem[]>([]), [filters, setFilters] = useState<any>({ categorias: [], marcas: [] });
  const [categories, setCategories] = useState<number[]>([]), [brands, setBrands] = useState<number[]>([]), [priceMin, setPriceMin] = useState(''), [priceMax, setPriceMax] = useState(''), [search, setSearch] = useState('');
  const [priority, setPriority] = useState<Priority>('BALANCEADO'), [showFilters, setShowFilters] = useState(false), [showCart, setShowCart] = useState(false);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [matching, setMatching] = useState(false);
  const [error, setError] = useState<string | null>(null), [cartError, setCartError] = useState<string | null>(null), [filterError, setFilterError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastAnim = useRef(new Animated.Value(0)).current;
  const bump = useRef(new Animated.Value(1)).current;

  const load = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    mode === 'refresh' ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const [catalog, available, saved] = await withRetry(() => Promise.all([
        b2bService.catalog({ categorias: categories.length ? categories : null, marcas: brands.length ? brands : null, precioMin: priceMin ? Number(priceMin) : null, precioMax: priceMax ? Number(priceMax) : null, especificaciones: [] }),
        b2bService.productFilters(),
        storage.getCart<CartItem>(),
      ]));
      setProducts(catalog || []);
      setFilters(available || { categorias: [], marcas: [] });
      setCart(saved || []);
    } catch (e) {
      setError(apiError(e, 'No se pudo cargar el catálogo.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [categories, brands, priceMin, priceMax]);
  useEffect(() => { void load(); }, [load]);
  useFocusEffect(useCallback(() => { storage.getCart<CartItem>().then(saved => setCart(saved || [])).catch(() => undefined); }, []));
  useEffect(() => { if (typeof searchParam === 'string' && searchParam) setSearch(searchParam); }, [searchParam]);

  const visible = useMemo(() => products.filter(p => [p.producto, p.nombre, p.marca, p.categoria, p.descripcion].filter(Boolean).join(' ').toLowerCase().includes(search.trim().toLowerCase())), [products, search]);
  const units = cart.reduce((n, x) => n + x.qty, 0);
  const estimated = cart.reduce((n, x) => n + Number(x.precioReferencia || 0) * x.qty, 0);
  const activeFilters = categories.length + brands.length + (priceMin ? 1 : 0) + (priceMax ? 1 : 0);

  const showToast = (text: string) => {
    setToast(text);
    toastAnim.setValue(0);
    Animated.sequence([
      Animated.timing(toastAnim, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(1300),
      Animated.timing(toastAnim, { toValue: 0, duration: 160, useNativeDriver: true }),
    ]).start(() => setToast(null));
    Animated.sequence([
      Animated.timing(bump, { toValue: 1.15, duration: 110, useNativeDriver: true }),
      Animated.timing(bump, { toValue: 1, duration: 140, useNativeDriver: true }),
    ]).start();
  };

  const toggle = (id: number, source: number[], update: (value: number[]) => void) => update(source.includes(id) ? source.filter(x => x !== id) : [...source, id]);
  const saveCart = async (next: CartItem[]) => { setCart(next); setCartError(null); await storage.setCart(next); };
  const qtyOf = (id: number) => cart.find(x => x.idProducto === id)?.qty || 0;
  const setQty = (id: number, qty: number) => void saveCart(qty <= 0 ? cart.filter(x => x.idProducto !== id) : cart.map(x => x.idProducto === id ? { ...x, qty } : x));
  const add = async (p: Product) => {
    const id = Number(p.idProducto || p.id); if (!id) return;
    const old = cart.find(x => x.idProducto === id);
    await saveCart(old ? cart.map(x => x.idProducto === id ? { ...x, qty: x.qty + 1 } : x) : [...cart, { idProducto: id, name: p.producto || p.nombre || 'Producto', detail: [p.marca, p.categoria].filter(Boolean).join(' · '), qty: 1, precioReferencia: p.precioUnitario || p.precio || null, categoria: p.categoria, marca: p.marca }]);
    showToast(`${p.producto || p.nombre || 'Producto'} agregado al RFQ`);
  };
  const apply = () => {
    const min = Number(priceMin || 0), max = Number(priceMax || 0);
    if (min && max && min > max) { setFilterError('El precio mínimo no puede superar al máximo.'); return; }
    setFilterError(null);
    setShowFilters(false);
  };
  const find = async () => {
    if (!cart.length) { setCartError('Agrega al menos un producto a tu RFQ.'); return; }
    setMatching(true); setCartError(null);
    try {
      // Solo marcas/categorías filtran proveedores; el rango de precio del catálogo es por unidad, no por total.
      const result = await b2bService.rfqMatches({ items: cart.map(x => ({ idProducto: x.idProducto, cantidad: x.qty })), filtro: { marcas: brands, categorias: categories, precioMin: null, precioMax: null }, prioridad: priority });
      await storage.setSelectedProvider({ providers: Array.isArray(result) ? result : [], cart, priority });
      setShowCart(false);
      router.push('/rfq-results');
    } catch (e) {
      setCartError(apiError(e, 'No se pudo buscar proveedores. Inténtalo otra vez.'));
    } finally {
      setMatching(false);
    }
  };

  if (loading && !products.length) return <Loading />;

  return <View style={s.root}>
    <FlatList
      data={visible}
      keyExtractor={(p, i) => String(p.idProducto || p.id || i)}
      contentContainerStyle={s.list}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load('refresh')} tintColor={c.accent} />}
      ListHeaderComponent={<View style={{ gap: 12 }}>
        <View style={s.hero}>
          <Text style={s.heroTitle}>Encuentra tecnología para tu empresa</Text>
          <Text style={s.heroCopy}>Agrega productos a tu RFQ y compara proveedores en un toque.</Text>
        </View>
        <View style={s.searchRow}>
          <View style={s.searchBox}>
            <Ionicons name="search" size={18} color={c.muted} />
            <TextInput value={search} onChangeText={setSearch} placeholder="Producto, marca o categoría" placeholderTextColor={c.muted} style={s.searchInput} returnKeyType="search" accessibilityLabel="Buscar en catálogo" />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Limpiar búsqueda"><Ionicons name="close-circle" size={18} color={c.muted} /></Pressable> : null}
          </View>
          <Pressable onPress={() => setShowFilters(true)} style={({ pressed }) => [s.filterBtn, activeFilters > 0 && { borderColor: c.primary }, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={`Filtros${activeFilters ? `, ${activeFilters} activos` : ''}`}>
            <Ionicons name="options-outline" size={20} color={activeFilters ? c.accentText : c.text} />
            {activeFilters ? <View style={s.filterCount}><Text style={s.filterCountText}>{activeFilters}</Text></View> : null}
          </Pressable>
        </View>
        {error ? <ErrorState title="No pudimos cargar el catálogo" detail={error} onRetry={() => void load()} /> : null}
        <Text style={s.resultsText}>{visible.length} {visible.length === 1 ? 'producto' : 'productos'}{search ? ` para “${search}”` : ''}</Text>
      </View>}
      ListEmptyComponent={error ? null : <EmptyState title="No encontramos productos" detail="Cambia la búsqueda o limpia los filtros." />}
      renderItem={({ item, index }) => {
        const id = Number(item.idProducto || item.id);
        const qty = qtyOf(id);
        const image = item.imagenes?.find(x => x.principal)?.url || item.imagenes?.[0]?.url;
        const price = item.precioUnitario || item.precio;
        return <FadeIn index={index}>
          <View style={[s.product, qty > 0 && { borderColor: c.primary }]}>
            <Pressable style={({ pressed }) => [s.productTap, pressed && { opacity: 0.85 }]} onPress={() => router.push({ pathname: '/reviews', params: { productId: String(id), product: String(item.producto || item.nombre || 'Producto') } })} accessibilityRole="button" accessibilityLabel={`Ver proveedores y reseñas de ${item.producto || item.nombre}`}>
              {image ? <Image source={{ uri: image }} style={s.image} /> : <View style={s.placeholder}><Ionicons name="hardware-chip-outline" size={28} color={c.muted} /></View>}
              <View style={s.info}>
                <Text style={s.name} numberOfLines={2}>{item.producto || item.nombre || 'Producto'}</Text>
                <Text style={s.meta} numberOfLines={1}>{[item.marca, item.categoria].filter(Boolean).join(' · ') || 'Catálogo B2B'}</Text>
                <Text style={s.price}>{price ? `Desde ${soles(price)}` : 'Precio según proveedor'}</Text>
                <View style={s.reviewsLink}><Text style={s.reviewsText}>Proveedores y reseñas</Text><Ionicons name="chevron-forward" size={14} color={c.accentText} /></View>
              </View>
            </Pressable>
            {qty > 0 ? <View style={s.stepperRow}>
              <Text style={s.inCart}><Ionicons name="checkmark-circle" size={14} color={c.successText} /> En tu RFQ</Text>
              <Stepper value={qty} onChange={v => setQty(id, v)} styles={s} color={c.text} />
            </View> : <Pressable onPress={() => void add(item)} style={({ pressed }) => [s.addBtn, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={`Agregar ${item.producto || item.nombre} al RFQ`}>
              <Ionicons name="add" size={18} color={c.accentText} /><Text style={s.addText}>Agregar al RFQ</Text>
            </Pressable>}
          </View>
        </FadeIn>;
      }}
    />

    {toast ? <Animated.View pointerEvents="none" style={[s.toast, { opacity: toastAnim, transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] }]}>
      <Ionicons name="checkmark-circle" size={18} color="#22c55e" /><Text style={s.toastText} numberOfLines={1}>{toast}</Text>
    </Animated.View> : null}

    {cart.length ? <Animated.View style={[s.cartBar, { transform: [{ scale: bump }] }]}>
      <Pressable onPress={() => { setCartError(null); setShowCart(true); }} style={({ pressed }) => [s.cartBarInner, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={`Ver RFQ con ${units} unidades`}>
        <View style={s.cartBadge}><Text style={s.cartBadgeText}>{units}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.cartBarTitle}>Ver mi RFQ</Text>
          <Text style={s.cartBarMeta}>{cart.length} {cart.length === 1 ? 'producto' : 'productos'}{estimated ? ` · ref. ${soles(estimated)}` : ''}</Text>
        </View>
        <Ionicons name="arrow-forward" size={20} color="#fff" />
      </Pressable>
    </Animated.View> : null}

    {/* Filtros */}
    <Modal visible={showFilters} animationType="slide" onRequestClose={() => setShowFilters(false)}>
      <View style={[s.modal, { paddingTop: insets.top }]}>
        <View style={s.modalHeader}>
          <Pressable onPress={() => setShowFilters(false)} hitSlop={10} style={s.close} accessibilityRole="button" accessibilityLabel="Cerrar filtros"><Ionicons name="close" size={22} color={c.text} /></Pressable>
          <Text style={s.modalTitle}>Filtros</Text>
          <Pressable onPress={() => { setCategories([]); setBrands([]); setPriceMin(''); setPriceMax(''); setFilterError(null); }} hitSlop={8}><Text style={s.link}>Limpiar</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={s.modalContent}>
          <Text style={s.group}>Precio por unidad (S/)</Text>
          <View style={s.priceRow}>
            <View style={{ flex: 1 }}><Input label="Mínimo" keyboardType="decimal-pad" value={priceMin} onChangeText={setPriceMin} placeholder="0" /></View>
            <View style={{ flex: 1 }}><Input label="Máximo" keyboardType="decimal-pad" value={priceMax} onChangeText={setPriceMax} placeholder="Sin límite" /></View>
          </View>
          {filterError ? <Text style={s.error}>{filterError}</Text> : null}
          <Text style={s.group}>Categorías</Text>
          <View style={s.chips}>{(filters.categorias || []).map((x: any) => { const id = Number(x.idCategoria ?? x.id); const on = categories.includes(id); return <Pressable key={id} style={[s.chip, on && s.chipOn]} onPress={() => toggle(id, categories, setCategories)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}><Text style={[s.chipText, on && s.chipTextOn]}>{x.nombre || x.categoria}</Text></Pressable>; })}</View>
          <Text style={s.group}>Marcas</Text>
          <View style={s.chips}>{(filters.marcas || []).map((x: any) => { const id = Number(x.idMarca ?? x.id); const on = brands.includes(id); return <Pressable key={id} style={[s.chip, on && s.chipOn]} onPress={() => toggle(id, brands, setBrands)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}><Text style={[s.chipText, on && s.chipTextOn]}>{x.nombre || x.marca}</Text></Pressable>; })}</View>
        </ScrollView>
        <BottomBar><Button title="Ver resultados" onPress={apply} /></BottomBar>
      </View>
    </Modal>

    {/* RFQ */}
    <Modal visible={showCart} animationType="slide" onRequestClose={() => setShowCart(false)}>
      <View style={[s.modal, { paddingTop: insets.top }]}>
        <View style={s.modalHeader}>
          <Pressable onPress={() => setShowCart(false)} hitSlop={10} style={s.close} accessibilityRole="button" accessibilityLabel="Volver al catálogo"><Ionicons name="arrow-back" size={22} color={c.text} /></Pressable>
          <Text style={s.modalTitle}>Tu solicitud RFQ</Text>
          {cart.length ? <Pressable onPress={() => void saveCart([])} hitSlop={8}><Text style={[s.link, { color: c.dangerText }]}>Vaciar</Text></Pressable> : <View style={{ width: 40 }} />}
        </View>
        <FlowSteps step={0} />
        <ScrollView contentContainerStyle={s.modalContent}>
          {cart.length ? cart.map(x => <View key={x.idProducto} style={s.cartItem}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.name} numberOfLines={2}>{x.name}</Text>
              <Text style={s.meta} numberOfLines={1}>{x.detail || 'Producto'}</Text>
              {x.precioReferencia ? <Text style={s.cartRef}>Ref. {soles(Number(x.precioReferencia) * x.qty)}</Text> : null}
            </View>
            <Stepper value={x.qty} onChange={v => setQty(x.idProducto, v)} styles={s} color={c.text} />
          </View>) : <EmptyState title="Aún no agregas productos" detail="Explora el catálogo para preparar una cotización." />}

          <Text style={s.group}>¿Qué priorizas?</Text>
          <View style={s.priorities}>
            {PRIORITIES.map(p => <Pressable key={p.key} onPress={() => setPriority(p.key)} accessibilityRole="radio" accessibilityState={{ checked: priority === p.key }} style={[s.priority, priority === p.key && s.priorityOn]}>
              <Ionicons name={p.icon} size={20} color={priority === p.key ? c.accentText : c.muted} />
              <Text style={[s.priorityLabel, priority === p.key && { color: c.text }]}>{p.label}</Text>
              <Text style={s.priorityHint} numberOfLines={2}>{p.hint}</Text>
            </Pressable>)}
          </View>
          {cartError ? <Text style={s.error} accessibilityLiveRegion="polite">{cartError}</Text> : null}
        </ScrollView>
        <BottomBar>
          <View style={s.totalRow}><Text style={s.meta}>{units} {units === 1 ? 'unidad' : 'unidades'}</Text>{estimated ? <Text style={s.totalRef}>Referencial {soles(estimated)}</Text> : null}</View>
          <Button title={matching ? 'Buscando proveedores…' : 'Buscar proveedores'} loading={matching} onPress={() => void find()} disabled={!cart.length} />
        </BottomBar>
      </View>
    </Modal>
  </View>;
}

function Stepper({ value, onChange, styles, color }: { value: number; onChange: (v: number) => void; styles: any; color: string }) {
  return <View style={styles.stepper}>
    <Pressable onPress={() => onChange(value - 1)} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]} hitSlop={6} accessibilityRole="button" accessibilityLabel={value === 1 ? 'Quitar del RFQ' : 'Disminuir cantidad'}>
      <Ionicons name={value === 1 ? 'trash-outline' : 'remove'} size={18} color={color} />
    </Pressable>
    <Text style={styles.stepValue} accessibilityLabel={`Cantidad ${value}`}>{value}</Text>
    <Pressable onPress={() => onChange(value + 1)} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]} hitSlop={6} accessibilityRole="button" accessibilityLabel="Aumentar cantidad">
      <Ionicons name="add" size={18} color={color} />
    </Pressable>
  </View>;
}

const useStyles = () => useThemedStyles(c => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  list: { padding: spacing.md, paddingBottom: 120, gap: 12 },
  hero: { backgroundColor: c.navy, padding: spacing.lg, borderRadius: 18, gap: 6 },
  heroTitle: { fontSize: 22, fontWeight: '800', color: '#fff' },
  heroCopy: { color: '#dbeafe', lineHeight: 20 },
  searchRow: { flexDirection: 'row', gap: 10 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  searchInput: { flex: 1, color: c.text, fontSize: 15, paddingVertical: 10 },
  filterBtn: { width: 50, height: 50, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  filterCount: { position: 'absolute', top: 6, right: 6, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  filterCountText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  resultsText: { color: c.muted, fontSize: 13 },
  product: { backgroundColor: c.surfaceRaised, borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 14, gap: 12 },
  productTap: { flexDirection: 'row', gap: 12 },
  image: { width: 92, height: 92, borderRadius: 12, backgroundColor: c.surfaceSoft },
  placeholder: { width: 92, height: 92, borderRadius: 12, backgroundColor: c.surfaceSoft, justifyContent: 'center', alignItems: 'center' },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 16, fontWeight: '800', color: c.text },
  meta: { color: c.muted, fontSize: 13 },
  price: { fontWeight: '800', color: c.text, marginTop: 2 },
  reviewsLink: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  reviewsText: { color: c.accentText, fontSize: 12, fontWeight: '700' },
  addBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSoft },
  addText: { color: c.accentText, fontWeight: '800' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inCart: { color: c.successText, fontWeight: '700', fontSize: 13 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  stepBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 30, textAlign: 'center', color: c.text, fontWeight: '800', fontSize: 16, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  toast: { position: 'absolute', left: spacing.md, right: spacing.md, top: 12, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, backgroundColor: c.navy, borderWidth: 1, borderColor: c.border },
  toastText: { flex: 1, color: '#fff', fontWeight: '600' },
  cartBar: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: 16 },
  cartBarInner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingRight: 16, borderRadius: 16, backgroundColor: c.primary, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  cartBadge: { minWidth: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  cartBadgeText: { color: '#fff', fontWeight: '800' },
  cartBarTitle: { color: '#fff', fontWeight: '800', fontSize: 15 },
  cartBarMeta: { color: 'rgba(255,255,255,0.85)', fontSize: 12 },
  modal: { flex: 1, backgroundColor: c.bg },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingVertical: 10 },
  close: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.border },
  modalTitle: { flex: 1, fontSize: 20, fontWeight: '800', color: c.text },
  modalContent: { padding: spacing.md, gap: 12, paddingBottom: spacing.xl },
  link: { color: c.accentText, fontWeight: '800' },
  group: { fontSize: 15, fontWeight: '800', color: c.text, marginTop: 8 },
  priceRow: { flexDirection: 'row', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { borderColor: c.primary, backgroundColor: c.surfaceSoft },
  chipText: { color: c.text, fontWeight: '600' },
  chipTextOn: { color: c.accentText },
  cartItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.border },
  cartRef: { color: c.text, fontSize: 12, fontWeight: '700', marginTop: 4 },
  priorities: { flexDirection: 'row', gap: 8 },
  priority: { flex: 1, gap: 4, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  priorityOn: { borderColor: c.primary, backgroundColor: c.surfaceSoft },
  priorityLabel: { color: c.muted, fontWeight: '800' },
  priorityHint: { color: c.muted, fontSize: 11, lineHeight: 15 },
  error: { padding: 10, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.1)', color: c.dangerText, overflow: 'hidden' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  totalRef: { color: c.text, fontWeight: '800' },
}));
